import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { ensureIndexes } from './config/indexes.js';
import { User } from './modules/users/user.model.js';
import { Doctor } from './modules/doctors/doctor.model.js';
import { IntakeQuestion } from './modules/intake/intake.model.js';
import { Specialty } from './modules/specialties/specialty.model.js';
import { DoctorSchedule } from './modules/schedules/schedule.model.js';
import { TimeSlot } from './modules/appointments/slot.model.js';
import { Appointment } from './modules/appointments/appointment.model.js';
import { MedicalRecord, Prescription, LabOrder, Invoice } from './modules/clinical/clinical.models.js';
import { Clinic, ClinicMembership } from './modules/tenancy/tenancy.models.js';
import { zonedWallTimeToUtc } from './utils/timezone.js';

const specialtyNames = ['Family Medicine', 'Cardiology', 'Dermatology', 'Pediatrics'];
const demoDoctors = [
  { fullName: 'Dr. Maya Hassan', email: 'maya.hassan.demo@example.com', specialty: 'Family Medicine', fee: 350 },
  { fullName: 'Dr. Omar Nabil', email: 'omar.nabil.demo@example.com', specialty: 'Cardiology', fee: 500 },
  { fullName: 'Dr. Salma Fawzy', email: 'salma.fawzy.demo@example.com', specialty: 'Dermatology', fee: 400 },
];

/** Development/demo data for ONE demo clinic. Refuses to run in production. */
async function main() {
  if (env.NODE_ENV === 'production') throw new Error('Demo seed is disabled in production.');
  const password = process.env.DEMO_PASSWORD;
  if (!password || password.length < 12) throw new Error('Set DEMO_PASSWORD to a unique password of at least 12 characters before running this script.');
  await connectDatabase();
  await ensureIndexes();
  const passwordHash = await bcrypt.hash(password, 12);
  const clinic = await Clinic.findOneAndUpdate({ slug: 'demo-clinic' }, { $setOnInsert: { name: 'Carepoint Demo Clinic', slug: 'demo-clinic', timezone: 'Africa/Cairo', status: 'active' } }, { upsert: true, new: true });
  const clinicId = clinic!._id;
  const member = (userId: unknown, role: string) => ClinicMembership.updateOne({ userId, clinicId }, { $setOnInsert: { userId, clinicId, role, status: 'active' } }, { upsert: true });

  let admin = await User.findOne({ email: 'admin.demo@example.com' });
  if (!admin) admin = await User.create({ fullName: 'Demo Clinic Admin', email: 'admin.demo@example.com', passwordHash, role: 'admin' });
  await member(admin._id, 'clinic_admin');

  const specialties = new Map<string, mongoose.Types.ObjectId>();
  for (const name of specialtyNames) {
    const item = await Specialty.findOneAndUpdate({ clinicId, name }, { $setOnInsert: { clinicId, name, description: `${name} consultations`, isActive: true } }, { upsert: true, new: true });
    specialties.set(name, item!._id);
  }
  // Starter intake questions (only created once per clinic and specialty)
  const starterQuestions: Record<string, { text: string; options: string[]; redFlagOptions?: string[]; allowMultiple?: boolean; required?: boolean }[]> = {
    'Family Medicine': [
      { text: 'How long have you had these symptoms?', options: ['Less than a week', '1 to 4 weeks', 'More than a month'], required: true },
      { text: 'Which symptoms do you have?', options: ['Fever', 'Cough', 'Headache', 'Fatigue', 'Body pain'], allowMultiple: true },
      { text: 'Do you have any of these warning signs?', options: ['Chest pain', 'Difficulty breathing', 'Fainting', 'None of these'], redFlagOptions: ['Chest pain', 'Difficulty breathing', 'Fainting'], allowMultiple: true, required: true },
    ],
    Cardiology: [
      { text: 'Do you feel chest pain?', options: ['No', 'Only when exercising', 'At rest too'], redFlagOptions: ['At rest too'], required: true },
      { text: 'Do you have any of these?', options: ['High blood pressure', 'Diabetes', 'Family history of heart disease'], allowMultiple: true },
    ],
    Dermatology: [
      { text: 'Where is the problem?', options: ['Face', 'Scalp', 'Body', 'Hands or feet'], allowMultiple: true, required: true },
      { text: 'Is it itchy?', options: ['Yes', 'No', 'Sometimes'] },
    ],
    Pediatrics: [
      { text: 'How old is the child?', options: ['Under 1 year', '1 to 5 years', '6 to 12 years'], required: true },
      { text: 'Does the child have a fever?', options: ['Yes', 'No'] },
      { text: 'Does the child have any of these?', options: ['Trouble breathing', 'Refusing to drink', 'Unusual sleepiness', 'None of these'], redFlagOptions: ['Trouble breathing', 'Refusing to drink', 'Unusual sleepiness'], allowMultiple: true },
    ],
  };
  for (const [name, list] of Object.entries(starterQuestions)) {
    const specialtyId = specialties.get(name)!;
    if (await IntakeQuestion.exists({ clinicId, specialtyId })) continue;
    await IntakeQuestion.insertMany(list.map((q, i) => ({ clinicId, specialtyId, text: q.text, options: q.options, redFlagOptions: q.redFlagOptions ?? [], allowMultiple: !!q.allowMultiple, required: !!q.required, order: i + 1, isActive: true })));
  }
  const doctorIds: mongoose.Types.ObjectId[] = [];
  for (const details of demoDoctors) {
    let user = await User.findOne({ email: details.email });
    if (!user) user = await User.create({ fullName: details.fullName, email: details.email, passwordHash, role: 'doctor', isActive: true });
    if (user.role !== 'doctor') throw new Error(`Demo email ${details.email} is assigned to a non-doctor account.`);
    const doctor = await Doctor.findOneAndUpdate({ userId: user._id }, { $setOnInsert: { userId: user._id, specialtyIds: [specialties.get(details.specialty)], consultationFee: details.fee, consultationDurationMinutes: 30, isAcceptingAppointments: true } }, { upsert: true, new: true });
    await member(user._id, 'doctor');
    doctorIds.push(doctor!._id);
    for (const dayOfWeek of [0, 1, 2, 3, 4]) { // Egypt works Sunday-Thursday
      await DoctorSchedule.updateOne({ clinicId, doctorId: doctor!._id, dayOfWeek, startTime: '09:00', endTime: '13:00' }, { $setOnInsert: { clinicId, doctorId: doctor!._id, dayOfWeek, startTime: '09:00', endTime: '13:00', slotDurationMinutes: 30, isActive: true } }, { upsert: true });
    }
  }
  let demoPatient = await User.findOne({ email: 'patient.demo@example.com' });
  if (!demoPatient) demoPatient = await User.create({ fullName: 'Adam Demo Patient', email: 'patient.demo@example.com', passwordHash, role: 'patient', isActive: true });
  if (demoPatient.role !== 'patient') throw new Error('The demo patient email belongs to another account role.');
  await member(demoPatient._id, 'patient');

  const demoDoctorId = doctorIds[0];
  const visitStart = new Date('2026-01-15T10:00:00.000Z');
  const visitEnd = new Date(visitStart.getTime() + 30 * 60000);
  let visitSlot = await TimeSlot.findOne({ doctorId: demoDoctorId, startAt: visitStart });
  if (!visitSlot) visitSlot = await TimeSlot.create({ clinicId, doctorId: demoDoctorId, startAt: visitStart, endAt: visitEnd, status: 'booked' });
  let appt = await Appointment.findOne({ clinicId, patientId: demoPatient._id, doctorId: demoDoctorId, startAt: visitStart });
  if (!appt) appt = await Appointment.create({ clinicId, patientId: demoPatient._id, doctorId: demoDoctorId, timeSlotId: visitSlot._id, startAt: visitStart, endAt: visitEnd, reason: 'Routine follow-up', status: 'completed' });
  if (!visitSlot.appointmentId) { visitSlot.status = 'booked'; visitSlot.appointmentId = appt._id; await visitSlot.save(); }
  let record = await MedicalRecord.findOne({ appointmentId: appt._id });
  if (!record) record = await MedicalRecord.create({ clinicId, patientId: demoPatient._id, doctorId: demoDoctorId, appointmentId: appt._id, diagnosis: 'Routine follow-up', symptoms: 'Mild seasonal symptoms', notes: 'Demo clinical record for testing the patient portal.' });
  if (!(await Prescription.exists({ medicalRecordId: record._id }))) await Prescription.create({ clinicId, patientId: demoPatient._id, doctorId: demoDoctorId, medicalRecordId: record._id, items: [{ medication: 'Demo medication', dosage: 'One tablet', frequency: 'Once daily', duration: '5 days', instructions: 'Demo data only. Do not use as medical advice.' }] });
  if (!(await LabOrder.exists({ medicalRecordId: record._id }))) await LabOrder.create({ clinicId, patientId: demoPatient._id, doctorId: demoDoctorId, medicalRecordId: record._id, tests: [{ name: 'Complete blood count', instructions: 'Demo request' }], status: 'requested' });
  if (!(await Invoice.exists({ appointmentId: appt._id }))) await Invoice.create({ clinicId, patientId: demoPatient._id, appointmentId: appt._id, invoiceNumber: 'CP-DEMO-0001', items: [{ description: 'Consultation', quantity: 1, unitPrice: 350 }], subtotal: 350, discount: 0, total: 350, paidAmount: 0, status: 'unpaid', payments: [] });

  // 14 days of future slots, wall-clock in the clinic timezone
  const schedules = await DoctorSchedule.find({ clinicId, doctorId: { $in: doctorIds }, isActive: true }).lean();
  const operations: any[] = [];
  const today = new Date();
  for (let i = 0; i <= 14; i++) {
    const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + i));
    for (const schedule of schedules.filter((s) => s.dayOfWeek === day.getUTCDay())) {
      const [sh, sm] = schedule.startTime.split(':').map(Number); const [eh, em] = schedule.endTime.split(':').map(Number);
      const start = zonedWallTimeToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), sh, sm, clinic!.timezone);
      const end = zonedWallTimeToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), eh, em, clinic!.timezone);
      if (!start || !end) continue;
      const step = schedule.slotDurationMinutes * 60000;
      for (let t = start.getTime(); t + step <= end.getTime(); t += step) {
        const startAt = new Date(t); const endAt = new Date(t + step);
        if (startAt > new Date()) operations.push({ updateOne: { filter: { clinicId, doctorId: schedule.doctorId, startAt }, update: { $setOnInsert: { clinicId, doctorId: schedule.doctorId, startAt, endAt, status: 'available' } }, upsert: true } });
      }
    }
  }
  if (operations.length) await TimeSlot.bulkWrite(operations, { ordered: false });

  // Every doctor in the demo clinic gets a working demo login, so a reviewer can sign in as the doctor a
  // booking was made with and see it arrive. Only @example.com demo accounts are touched; a real address
  // is never reset here, and this whole script refuses to run in production.
  const doctorMemberships = await ClinicMembership.find({ clinicId, role: 'doctor', status: 'active' }).select('userId').lean();
  const doctorUsers = await User.find({ _id: { $in: doctorMemberships.map((m) => m.userId) }, email: /@example\.com$/ }).select('fullName email').lean();
  if (doctorUsers.length) {
    await User.updateMany({ _id: { $in: doctorUsers.map((u) => u._id) } }, { $set: { passwordHash, isActive: true } });
  }
  const skipped = doctorMemberships.length - doctorUsers.length;
  console.info(`Demo doctor logins ready (shared DEMO_PASSWORD): ${doctorUsers.map((u) => `${u.fullName} <${u.email}>`).join(', ') || 'none'}`);
  if (skipped > 0) console.info(`${skipped} doctor account(s) in the demo clinic are not @example.com demo accounts and were left alone.`);
  console.info(`Demo clinic "${clinic!.slug}" ready: ${specialties.size} specialties, ${doctorIds.length} doctors, 1 admin, 1 patient, ${operations.length} future slot candidates.`);
  await mongoose.disconnect();
}
main().catch(async (error) => { console.error(error); await mongoose.disconnect().catch(() => undefined); process.exit(1); });
