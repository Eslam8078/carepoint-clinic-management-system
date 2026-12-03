import { User } from '../modules/users/user.model.js';
import { Doctor } from '../modules/doctors/doctor.model.js';
import { Specialty } from '../modules/specialties/specialty.model.js';
import { DoctorSchedule } from '../modules/schedules/schedule.model.js';
import { TimeSlot } from '../modules/appointments/slot.model.js';
import { Appointment } from '../modules/appointments/appointment.model.js';
import { Notification } from '../modules/notifications/notification.model.js';
import { MedicalRecord, Prescription, Invoice, LabOrder, AuditLog, DoctorReview } from '../modules/clinical/clinical.models.js';
import { Clinic, ClinicBranch, ClinicMembership } from '../modules/tenancy/tenancy.models.js';
import { RefreshSession, PasswordReset } from '../modules/auth/session.model.js';
import { IntakeQuestion } from '../modules/intake/intake.model.js';
import { PaymentAttempt } from '../modules/payments/payment.model.js';


export async function ensureIndexes() {
  await User.createIndexes();
  await Clinic.createIndexes();
  await ClinicBranch.createIndexes();
  await ClinicMembership.createIndexes();
  await RefreshSession.createIndexes();
  await PasswordReset.createIndexes();
  await Doctor.createIndexes();
  await Specialty.createIndexes();
  await DoctorSchedule.createIndexes();
  await TimeSlot.createIndexes();
  await Appointment.createIndexes();
  await Notification.createIndexes();
  await MedicalRecord.createIndexes();
  await Prescription.createIndexes();
  await Invoice.createIndexes();
  await LabOrder.createIndexes();
  await AuditLog.createIndexes();
  await DoctorReview.createIndexes();
  await IntakeQuestion.createIndexes();
  await PaymentAttempt.createIndexes();
  console.info('Required database indexes are present');
}
