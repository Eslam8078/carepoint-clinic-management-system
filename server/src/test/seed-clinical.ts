import { ClinicFixture } from './harness.js';

/** Creates one slot, completed appointment, record, prescription, lab order, invoice, review, notification and payment attempt inside a clinic fixture. */
export async function seedClinical(f: ClinicFixture, tag: string) {
  const { TimeSlot } = await import('../modules/appointments/slot.model.js');
  const { Appointment } = await import('../modules/appointments/appointment.model.js');
  const { MedicalRecord, Prescription, LabOrder, Invoice, DoctorReview, AuditLog } = await import('../modules/clinical/clinical.models.js');
  const { Notification } = await import('../modules/notifications/notification.model.js');
  const { PaymentAttempt } = await import('../modules/payments/payment.model.js');
  const clinicId = f.clinic._id;
  const startAt = new Date(Date.now() - 3 * 3600_000); const endAt = new Date(startAt.getTime() + 1800_000);
  const slot = await TimeSlot.create({ clinicId, doctorId: f.doctor._id, startAt, endAt, status: 'booked' });
  const appointment = await Appointment.create({ clinicId, patientId: f.patient._id, doctorId: f.doctor._id, timeSlotId: slot._id, startAt, endAt, status: 'completed' });
  const record = await MedicalRecord.create({ clinicId, patientId: f.patient._id, doctorId: f.doctor._id, appointmentId: appointment._id, diagnosis: `Secret diagnosis ${tag}` });
  const prescription = await Prescription.create({ clinicId, patientId: f.patient._id, doctorId: f.doctor._id, medicalRecordId: record._id, items: [{ medication: `Med ${tag}`, dosage: '1', frequency: 'daily', duration: '5d' }] });
  const lab = await LabOrder.create({ clinicId, patientId: f.patient._id, doctorId: f.doctor._id, medicalRecordId: record._id, tests: [{ name: `CBC ${tag}` }] });
  const invoice = await Invoice.create({ clinicId, patientId: f.patient._id, appointmentId: appointment._id, invoiceNumber: 'CP-TEST-0001', items: [{ description: 'Consultation', quantity: 1, unitPrice: 300 }], subtotal: 300, total: 300 });
  const review = await DoctorReview.create({ clinicId, patientId: f.patient._id, doctorId: f.doctor._id, appointmentId: appointment._id, rating: 5, status: 'pending' });
  const notification = await Notification.create({ clinicId, userId: f.patient._id, title: `Note ${tag}`, message: 'm', type: 'system' });
  const payment = await PaymentAttempt.create({ clinicId, invoiceId: invoice._id, patientId: f.patient._id, provider: 'paymob', amount: 300, merchantReference: `CP-REF-${tag}` });
  await AuditLog.create({ clinicId, actorId: f.admin._id, action: 'seed', resource: 'test', resourceId: tag });
  return { slot, appointment, record, prescription, lab, invoice, review, notification, payment };
}
