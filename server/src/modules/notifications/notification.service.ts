import mongoose from 'mongoose';
import { Notification } from './notification.model.js';
import { Appointment } from '../appointments/appointment.model.js';
import { Doctor } from '../doctors/doctor.model.js';

export type AppointmentNotificationEvent = 'booked' | 'cancelled' | 'rescheduled' | 'status';


export async function notifyAppointmentParties(appointmentId: string, event: AppointmentNotificationEvent, actorUserId?: string) {
  try {
    const appointment = await Appointment.findById(appointmentId).select('patientId doctorId startAt status').lean();
    if (!appointment) return;
    const doctor = await Doctor.findById(appointment.doctorId).select('userId').lean();
    const date = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(appointment.startAt);
    const recipients: { userId: mongoose.Types.ObjectId; title: string; message: string }[] = [];
    const patientId = appointment.patientId as mongoose.Types.ObjectId;
    const doctorUserId = doctor?.userId as mongoose.Types.ObjectId | undefined;

    if (event === 'booked') {
      recipients.push({ userId: patientId, title: 'Appointment booked', message: `Your visit is booked for ${date} (UTC).` });
      if (doctorUserId) recipients.push({ userId: doctorUserId, title: 'New appointment', message: `A new visit has been booked for ${date} (UTC).` });
    } else if (event === 'cancelled') {
      if (doctorUserId) recipients.push({ userId: doctorUserId, title: 'Appointment cancelled', message: `A visit scheduled for ${date} (UTC) was cancelled.` });
      recipients.push({ userId: patientId, title: 'Appointment cancelled', message: `Your visit scheduled for ${date} (UTC) is cancelled.` });
    } else if (event === 'rescheduled') {
      recipients.push({ userId: patientId, title: 'Appointment rescheduled', message: `Your visit is now scheduled for ${date} (UTC).` });
      if (doctorUserId) recipients.push({ userId: doctorUserId, title: 'Appointment rescheduled', message: `A visit has been moved to ${date} (UTC).` });
    } else {
      recipients.push({ userId: patientId, title: 'Appointment updated', message: `Your appointment status is now ${appointment.status.replaceAll('_', ' ')}.` });
      if (doctorUserId) recipients.push({ userId: doctorUserId, title: 'Appointment updated', message: `Appointment status changed to ${appointment.status.replaceAll('_', ' ')}.` });
    }

    const unique = new Map<string, typeof recipients[number]>();
    recipients.forEach((recipient) => {
      const id = String(recipient.userId);
      if (id !== actorUserId || event === 'booked') unique.set(id, recipient);
    });
    const notificationType = event === 'status' ? 'appointment_status' : `appointment_${event}` as 'appointment_booked' | 'appointment_cancelled' | 'appointment_rescheduled';
    if (unique.size) {
      await Notification.insertMany([...unique.values()].map((item) => ({ ...item, type: notificationType, entityType: 'appointment' as const, entityId: appointment._id })), { ordered: false });
    }
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') console.warn('Appointment notification could not be created:', error);
  }
}
