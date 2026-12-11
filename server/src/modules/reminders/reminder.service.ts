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

export interface ReminderPass { due: number; sent: number }
export interface ReminderRun {
  due: number; sent: number; failed: number; skippedReason?: 'email_not_configured';
  dayBefore: ReminderPass; hourBefore: ReminderPass;
}

/** Two reminders per visit: the day before, and about an hour before it starts. */
const DAY_BEFORE_HOURS = 24;
const HOUR_BEFORE_MS = 60 * 60_000;

/**
 * The word a patient should read for a visit: "today" when the visit falls on the clinic's own
 * calendar day, otherwise "tomorrow". A booking made a few hours ahead is still a today visit,
 * so the day-before reminder must not call it tomorrow.
 */
function visitDayWord(startAt: Date, timeZone: string, now: Date) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  return day.format(startAt) === day.format(now) ? 'today' : 'tomorrow';
}

/**
 * Emails a reminder for every confirmed appointment that starts within `windowHours` and has not been reminded.
 * If no email provider is configured nothing is marked as sent, so the reminders go out once email is set up.
 */
export async function runDueReminders(options: { now?: Date; windowHours?: number; provider?: ReminderProvider } = {}): Promise<ReminderRun> {
  const now = options.now ?? new Date();
  const provider = options.provider ?? emailReminderProvider;
  const dayHours = options.windowHours ?? DAY_BEFORE_HOURS;
  const passes: { key: 'dayBefore' | 'hourBefore'; flag: string; until: Date; lead: string }[] = [
    { key: 'dayBefore', flag: 'reminderSentAt', until: new Date(now.getTime() + dayHours * 3600_000), lead: 'tomorrow' },
    { key: 'hourBefore', flag: 'hourReminderSentAt', until: new Date(now.getTime() + HOUR_BEFORE_MS), lead: 'in about an hour' },
  ];
  const run: ReminderRun = { due: 0, sent: 0, failed: 0, dayBefore: { due: 0, sent: 0 }, hourBefore: { due: 0, sent: 0 } };
  for (const pass of passes) {
    const due = await Appointment.find({ status: 'confirmed', startAt: { $gt: now, $lte: pass.until }, [pass.flag]: { $exists: false } }).limit(500).lean();
    run[pass.key].due = due.length;
    run.due += due.length;
    if (!provider.isConfigured()) { run.skippedReason = 'email_not_configured'; continue; }
    for (const appointment of due) {
      try {
        const [patient, doctor, clinic] = await Promise.all([
          User.findById(appointment.patientId).select('fullName email isActive').lean(),
          Doctor.findById(appointment.doctorId).populate({ path: 'userId', select: 'fullName' }).lean() as Promise<any>,
          Clinic.findById(appointment.clinicId).select('name timezone').lean(),
        ]);
        if (!patient?.email || patient.isActive === false) { run.failed++; continue; }
        const when = new Intl.DateTimeFormat('en', { dateStyle: 'full', timeStyle: 'short', timeZone: clinic?.timezone ?? 'UTC' }).format(appointment.startAt);
        const lead = pass.key === 'dayBefore' ? visitDayWord(appointment.startAt, clinic?.timezone ?? 'UTC', now) : pass.lead;
        await provider.send({
          to: patient.email,
          subject: `Reminder: your visit at ${clinic?.name ?? 'the clinic'} is ${lead}`,
          text: `Hello ${patient.fullName},\n\nThis is a reminder of your appointment with ${doctor?.userId?.fullName ?? 'your doctor'} at ${clinic?.name ?? 'the clinic'}.\nWhen: ${when} (clinic time), ${lead}.\n\nIf you cannot come, please cancel or reschedule from your Carepoint account so someone else can use the slot.\n`,
        });
        await Appointment.updateOne({ _id: appointment._id, [pass.flag]: { $exists: false } }, { $set: { [pass.flag]: new Date(), reminderChannel: provider.channel } });
        run[pass.key].sent++;
        run.sent++;
      } catch { run.failed++; }
    }
  }
  return run;
}
