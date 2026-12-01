import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { ensureIndexes } from './config/indexes.js';
import { User } from './modules/users/user.model.js';
import { Doctor } from './modules/doctors/doctor.model.js';
import { Specialty } from './modules/specialties/specialty.model.js';
import { DoctorSchedule } from './modules/schedules/schedule.model.js';
import { TimeSlot } from './modules/appointments/slot.model.js';
import { Appointment } from './modules/appointments/appointment.model.js';
import { MedicalRecord, Prescription, LabOrder, Invoice } from './modules/clinical/clinical.models.js';

const specialtyNames = ['Family Medicine', 'Cardiology', 'Dermatology', 'Pediatrics'];
const demoDoctors = [
  { fullName: 'Dr. Maya Hassan', email: 'maya.hassan.demo@example.com', specialty: 'Family Medicine', fee: 350 },
  { fullName: 'Dr. Omar Nabil', email: 'omar.nabil.demo@example.com', specialty: 'Cardiology', fee: 500 },
  { fullName: 'Dr. Salma Fawzy', email: 'salma.fawzy.demo@example.com', specialty: 'Dermatology', fee: 400 },
];

async function main() {
  if (env.NODE_ENV === 'production') throw new Error('Demo seed is disabled in production.');
  const password = process.env.DEMO_PASSWORD;
  if (!password || password.length < 12) throw new Error('Set DEMO_PASSWORD to a unique password of at least 12 characters before running this script.');
  await connectDatabase();
  await ensureIndexes();
  const specialties = new Map<string, mongoose.Types.ObjectId>();
  for (const name of specialtyNames) {
    const item = await Specialty.findOneAndUpdate({ name }, { $setOnInsert: { name, description: `${name} consultations`, isActive: true } }, { upsert: true, new: true });
    if (!item) throw new Error(`Unable to seed specialty: ${name}`);
    specialties.set(name, item._id);
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const doctorIds: mongoose.Types.ObjectId[] = [];
  for (const details of demoDoctors) {
    let user = await User.findOne({ email: details.email });
    if (!user) user = await User.create({ fullName: details.fullName, email: details.email, passwordHash, role: 'doctor', isActive: true });
    if (user.role !== 'doctor') throw new Error(`Demo email ${details.email} is assigned to a non-doctor account.`);
    const specialtyId = specialties.get(details.specialty);
    if (!specialtyId) throw new Error(`Missing specialty: ${details.specialty}`);
    const doctor = await Doctor.findOneAndUpdate({ userId: user._id }, { $setOnInsert: { userId: user._id, specialtyIds: [specialtyId], consultationFee: details.fee, consultationDurationMinutes: 30, isAcceptingAppointments: true } }, { upsert: true, new: true });
    if (!doctor) throw new Error(`Unable to seed doctor: ${details.email}`);
    doctorIds.push(doctor._id);
    for (const dayOfWeek of [1, 2, 3, 4, 5]) {
      await DoctorSchedule.updateOne({ doctorId: doctor._id, dayOfWeek, startTime: '09:00', endTime: '13:00' }, { $setOnInsert: { doctorId: doctor._id, dayOfWeek, startTime: '09:00', endTime: '13:00', slotDurationMinutes: 30, isActive: true } }, { upsert: true });
    }
  }
  let demoPatient = await User.findOne({ email: 'patient.demo@example.com' });
  if (!demoPatient) demoPatient = await User.create({ fullName: 'Adam Demo Patient', email: 'patient.demo@example.com', passwordHash, role: 'patient', isActive: true });
  if (demoPatient.role !== 'patient') throw new Error('The demo patient email belongs to another account role.');
  const demoDoctorId = doctorIds[0];
  const visitStart = new Date('2026-01-15T10:00:00.000Z');
  const visitEnd = new Date(visitStart.getTime() + 30 * 60000);
  let visitSlot = await TimeSlot.findOne({ doctorId: demoDoctorId, startAt: visitStart });
  if (!visitSlot) visitSlot = await TimeSlot.create({ doctorId: demoDoctorId, startAt: visitStart, endAt: visitEnd, status: 'booked' });
  let demoAppointment = await Appointment.findOne({ patientId: demoPatient._id, doctorId: demoDoctorId, startAt: visitStart });
  if (!demoAppointment) demoAppointment = await Appointment.create({ patientId: demoPatient._id, doctorId: demoDoctorId, timeSlotId: visitSlot._id, startAt: visitStart, endAt: visitEnd, reason: 'Routine follow-up', status: 'completed' });
  if (visitSlot.status !== 'booked' || !visitSlot.appointmentId) {
    visitSlot.status = 'booked';
    visitSlot.appointmentId = demoAppointment._id;
    await visitSlot.save();
  }
  let demoRecord = await MedicalRecord.findOne({ appointmentId: demoAppointment._id });
  if (!demoRecord) demoRecord = await MedicalRecord.create({ patientId: demoPatient._id, doctorId: demoDoctorId, appointmentId: demoAppointment._id, diagnosis: 'Routine follow-up', symptoms: 'Mild seasonal symptoms', notes: 'Demo clinical record for testing the patient portal.' });
  if (!(await Prescription.exists({ medicalRecordId: demoRecord._id }))) await Prescription.create({ patientId: demoPatient._id, doctorId: demoDoctorId, medicalRecordId: demoRecord._id, items: [{ medication: 'Demo medication', dosage: 'One tablet', frequency: 'Once daily', duration: '5 days', instructions: 'Demo data only. Do not use as medical advice.' }] });
  if (!(await LabOrder.exists({ medicalRecordId: demoRecord._id }))) await LabOrder.create({ patientId: demoPatient._id, doctorId: demoDoctorId, medicalRecordId: demoRecord._id, tests: [{ name: 'Complete blood count', instructions: 'Demo request' }], status: 'requested' });
  if (!(await Invoice.exists({ appointmentId: demoAppointment._id }))) await Invoice.create({ patientId: demoPatient._id, appointmentId: demoAppointment._id, invoiceNumber: 'CP-DEMO-0001', items: [{ description: 'Consultation', quantity: 1, unitPrice: 350 }], subtotal: 350, discount: 0, total: 350, paidAmount: 0, status: 'unpaid', payments: [] });
  const schedules = await DoctorSchedule.find({ doctorId: { $in: doctorIds }, isActive: true }).lean();
  const from = new Date(); from.setUTCHours(0, 0, 0, 0);
  const to = new Date(from.getTime() + 14 * 86400000);
  const operations: any[] = [];
  for (let day = new Date(from); day <= to; day = new Date(day.getTime() + 86400000)) {
    for (const schedule of schedules.filter(s => s.dayOfWeek === day.getUTCDay())) {
      const [sh, sm] = schedule.startTime.split(':').map(Number); const [eh, em] = schedule.endTime.split(':').map(Number);
      let cursor = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), sh, sm));
      const end = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), eh, em));
      while (cursor.getTime() + schedule.slotDurationMinutes * 60000 <= end.getTime()) {
        const startAt = new Date(cursor); const endAt = new Date(cursor.getTime() + schedule.slotDurationMinutes * 60000);
        if (startAt > new Date()) operations.push({ updateOne: { filter: { doctorId: schedule.doctorId, startAt }, update: { $setOnInsert: { doctorId: schedule.doctorId, startAt, endAt, status: 'available' } }, upsert: true } });
        cursor = endAt;
      }
    }
  }
  if (operations.length) await TimeSlot.bulkWrite(operations, { ordered: false });
  console.info(`Demo data ready: ${specialties.size} specialties, ${doctorIds.length} doctors, one patient, one completed visit, and ${operations.length} future slot candidates.`);
  await mongoose.disconnect();
}
main().catch(async error => { console.error(error); await mongoose.disconnect().catch(() => undefined); process.exit(1); });
