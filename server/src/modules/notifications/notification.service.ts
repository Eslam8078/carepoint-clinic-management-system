import mongoose from 'mongoose';
import { Notification } from './notification.model.js';
import { Appointment } from '../appointments/appointment.model.js';
import { Doctor } from '../doctors/doctor.model.js';
import { Clinic } from '../tenancy/tenancy.models.js';

export type AppointmentNotificationEvent = 'booked' | 'cancelled' | 'rescheduled' | 'status';


export async function notifyAppointmentParties(appointmentId: string, event: AppointmentNotificationEvent, actorUserId?: string) {
  try {
    const appointment = await Appointment.findById(appointmentId).select('clinicId patientId doctorId startAt status redFlags').lean();
    if (!appointment) return;
    const doctor = await Doctor.findById(appointment.doctorId).select('userId').lean();
    const clinic = await Clinic.findById(appointment.clinicId).select('timezone').lean();
    const timeZone = clinic?.timezone ?? 'UTC';
    const date = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(appointment.startAt);
    const recipients: { userId: mongoose.Types.ObjectId; title: string; message: string }[] = [];
    const patientId = appointment.patientId as mongoose.Types.ObjectId;
    const doctorUserId = doctor?.userId as mongoose.Types.ObjectId | undefined;

    if (event === 'booked') {
      recipients.push({ userId: patientId, title: 'Appointment booked', message: `Your visit is booked for ${date} (clinic time).` });
      if (doctorUserId) recipients.push({ userId: doctorUserId, title: 'New appointment', message: `A new visit has been booked for ${date} (clinic time).` });
    } else if (event === 'cancelled') {
      if (doctorUserId) recipients.push({ userId: doctorUserId, title: 'Appointment cancelled', message: `A visit scheduled for ${date} (clinic time) was cancelled.` });
      recipients.push({ userId: patientId, title: 'Appointment cancelled', message: `Your visit scheduled for ${date} (clinic time) is cancelled.` });
    } else if (event === 'rescheduled') {
      recipients.push({ userId: patientId, title: 'Appointment rescheduled', message: `Your visit is now scheduled for ${date} (clinic time).` });
      if (doctorUserId) recipients.push({ userId: doctorUserId, title: 'Appointment rescheduled', message: `A visit has been moved to ${date} (clinic time).` });
    } else {
      recipients.push({ userId: patientId, title: 'Appointment updated', message: `Your appointment status is now ${appointment.status.replaceAll('_', ' ')}.` });
      if (doctorUserId) recipients.push({ userId: doctorUserId, title: 'Appointment updated', message: `Appointment status changed to ${appointment.status.replaceAll('_', ' ')}.` });
    }

    if (event === 'booked' && doctorUserId && appointment.redFlags?.length) {
      const detail = appointment.redFlags.map((f) => f.answer).join('; ').slice(0, 200);
      await Notification.create({ userId: doctorUserId, title: 'Red-flag alert', message: `A booking for ${date} (clinic time) has serious intake answers: ${detail}`, clinicId: appointment.clinicId, type: 'appointment_red_flag', entityType: 'appointment', entityId: appointment._id });
    }

    const unique = new Map<string, typeof recipients[number]>();
    recipients.forEach((recipient) => {
      const id = String(recipient.userId);
      if (id !== actorUserId || event === 'booked') unique.set(id, recipient);
    });
    const notificationType = event === 'status' ? 'appointment_status' : `appointment_${event}` as 'appointment_booked' | 'appointment_cancelled' | 'appointment_rescheduled';
    if (unique.size) {
      await Notification.insertMany([...unique.values()].map((item) => ({ ...item, clinicId: appointment.clinicId, type: notificationType, entityType: 'appointment' as const, entityId: appointment._id })), { ordered: false });
    }
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') console.warn('Appointment notification could not be created:', error);
  }
}
