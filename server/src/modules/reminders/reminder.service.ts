import { Appointment } from '../appointments/appointment.model.js';
import { Doctor } from '../doctors/doctor.model.js';
import { User } from '../users/user.model.js';
import { Clinic } from '../tenancy/tenancy.models.js';
import { isMailConfigured, sendMail } from '../auth/mailer.js';

export interface ReminderMessage { to: string; subject: string; text: string }
/** A delivery channel. Only email exists today; another channel would implement this same interface. */
export interface ReminderProvider { channel: 'email'; isConfigured(): boolean; send(message: ReminderMessage): Promise<void> }

export const emailReminderProvider: ReminderProvider = {
  channel: 'email',
  isConfigured: isMailConfigured,
  send: (message) => sendMail(message),
};

export interface ReminderRun { due: number; sent: number; failed: number; skippedReason?: 'email_not_configured' }

/**
 * Emails a reminder for every confirmed appointment that starts within `windowHours` and has not been reminded.
 * If no email provider is configured nothing is marked as sent, so the reminders go out once email is set up.
 */
export async function runDueReminders(options: { now?: Date; windowHours?: number; provider?: ReminderProvider } = {}): Promise<ReminderRun> {
  const now = options.now ?? new Date();
  const provider = options.provider ?? emailReminderProvider;
  const until = new Date(now.getTime() + (options.windowHours ?? 24) * 3600_000);
  const due = await Appointment.find({ status: 'confirmed', startAt: { $gt: now, $lte: until }, reminderSentAt: { $exists: false } }).limit(500).lean();
  if (!provider.isConfigured()) return { due: due.length, sent: 0, failed: 0, skippedReason: 'email_not_configured' };
  let sent = 0; let failed = 0;
  for (const appointment of due) {
    try {
      const [patient, doctor, clinic] = await Promise.all([
        User.findById(appointment.patientId).select('fullName email isActive').lean(),
        Doctor.findById(appointment.doctorId).populate({ path: 'userId', select: 'fullName' }).lean() as Promise<any>,
        Clinic.findById(appointment.clinicId).select('name timezone').lean(),
      ]);
      if (!patient?.email || patient.isActive === false) { failed++; continue; }
      const when = new Intl.DateTimeFormat('en', { dateStyle: 'full', timeStyle: 'short', timeZone: clinic?.timezone ?? 'UTC' }).format(appointment.startAt);
      await provider.send({
        to: patient.email,
        subject: `Reminder: your visit at ${clinic?.name ?? 'the clinic'} on ${when}`,
        text: `Hello ${patient.fullName},\n\nThis is a reminder of your appointment with ${doctor?.userId?.fullName ?? 'your doctor'} at ${clinic?.name ?? 'the clinic'}.\nWhen: ${when} (clinic time)\n\nIf you cannot come, please cancel or reschedule from your Carepoint account so someone else can use the slot.\n`,
      });
      await Appointment.updateOne({ _id: appointment._id, reminderSentAt: { $exists: false } }, { $set: { reminderSentAt: new Date(), reminderChannel: provider.channel } });
      sent++;
    } catch { failed++; }
  }
  return { due: due.length, sent, failed };
}
