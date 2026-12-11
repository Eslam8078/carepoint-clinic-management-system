import mongoose from 'mongoose';
import { WaitlistEntry } from './waitlist.model.js';
import { Doctor } from '../doctors/doctor.model.js';
import { Clinic } from '../tenancy/tenancy.models.js';
import { TimeSlot } from '../appointments/slot.model.js';
import { Notification } from '../notifications/notification.model.js';
import { User } from '../users/user.model.js';
import { env } from '../../config/env.js';
import { sendMail, isMailConfigured } from '../auth/mailer.js';
import { HttpError } from '../../utils/httpError.js';
import { localDateString, localParts, zonedWallTimeToUtc } from '../../utils/timezone.js';

async function clinicTimeZone(clinicId: string) {
  const clinic = await Clinic.findById(clinicId).select('timezone name').lean();
  if (!clinic) throw new HttpError(404, 'Clinic not found');
  return { timeZone: clinic.timezone ?? 'UTC', clinicName: clinic.name as string };
}

/** UTC bounds of a clinic-local calendar day, so a day query never depends on the server's own zone. */
export function dayBounds(date: string, timeZone: string) {
  const [year, month, day] = date.split('-').map(Number);
  const start = zonedWallTimeToUtc(year, month, day, 0, 0, timeZone);
  if (!start) throw new HttpError(400, 'That date does not exist in the clinic timezone');
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  const nextDate = next.toISOString().slice(0, 10);
  const [ny, nm, nd] = nextDate.split('-').map(Number);
  const end = zonedWallTimeToUtc(ny, nm, nd, 0, 0, timeZone);
  if (!end) throw new HttpError(400, 'That date does not exist in the clinic timezone');
  return { start, end };
}

export async function openSlotsOnDay(clinicId: string, doctorId: string, date: string, timeZone: string) {
  const { start, end } = dayBounds(date, timeZone);
  return TimeSlot.countDocuments({
    clinicId,
    doctorId,
    status: 'available',
    startAt: { $gte: start, $lt: end, $gt: new Date() },
  });
}

/** Patient joins the waitlist of a full day. Joining twice returns the place they already hold. */
export async function join(clinicId: string, patientId: string, doctorId: string, date: string) {
  const { timeZone } = await clinicTimeZone(clinicId);
  const today = localDateString(new Date(), timeZone);
  if (date < today) throw new HttpError(400, 'The waitlist is only for today or a later date');
  const doctor = await Doctor.findOne({ _id: doctorId, clinicId }).select('_id').lean();
  if (!doctor) throw new HttpError(404, 'Doctor not found in this clinic');
  dayBounds(date, timeZone);

  const active = { clinicId, doctorId, patientId, date, status: { $in: ['waiting', 'notified'] } };
  const existing = await WaitlistEntry.findOne(active).lean();
  if (existing) return { entry: existing, created: false, openSlots: await openSlotsOnDay(clinicId, doctorId, date, timeZone) };

  try {
    const entry = await WaitlistEntry.create({ clinicId, doctorId, patientId, date, status: 'waiting' });
    return { entry: entry.toObject(), created: true, openSlots: await openSlotsOnDay(clinicId, doctorId, date, timeZone) };
  } catch (error) {
    // A double submit loses the unique-index race; the place they hold is the same one.
    if ((error as { code?: number }).code === 11000) {
      const raced = await WaitlistEntry.findOne(active).lean();
      if (raced) return { entry: raced, created: false, openSlots: await openSlotsOnDay(clinicId, doctorId, date, timeZone) };
    }
    throw error;
  }
}

export async function mine(clinicId: string, patientId: string) {
  return WaitlistEntry.find({ clinicId, patientId, status: { $in: ['waiting', 'notified'] } })
    .populate({ path: 'doctorId', select: 'userId specialtyIds', populate: { path: 'userId', select: 'fullName' } })
    .sort({ date: 1, createdAt: 1 })
    .lean();
}

export async function leave(clinicId: string, patientId: string, id: string) {
  const left = await WaitlistEntry.findOneAndUpdate(
    { _id: id, clinicId, patientId, status: { $in: ['waiting', 'notified'] } },
    { $set: { status: 'left' } },
    { new: true },
  ).lean();
  if (!left) throw new HttpError(404, 'No waitlist place was found to remove');
  return left;
}

/** Admin view: who is waiting, per day, for the whole clinic. */
export async function forClinic(clinicId: string, date?: string) {
  const filter: Record<string, unknown> = { clinicId, status: { $in: ['waiting', 'notified'] } };
  if (date) filter.date = date;
  return WaitlistEntry.find(filter)
    .populate({ path: 'patientId', select: 'fullName email phone' })
    .populate({ path: 'doctorId', select: 'userId', populate: { path: 'userId', select: 'fullName' } })
    .sort({ date: 1, createdAt: 1 })
    .limit(200)
    .lean();
}

export interface FreedSlotNotice { date: string; notified: number; emailsSent: number; emailFailures: string[] }

/**
 * A visit was cancelled, so a time is free again. Everyone waiting on that doctor's
 * day gets an in-app notification and an email. Never throws: a cancellation must
 * not fail because a notification or a mail server did.
 */
export async function notifyWaitlistOfFreedSlot(clinicId: string, slotId: string): Promise<FreedSlotNotice | null> {
  try {
    const slot = await TimeSlot.findOne({ _id: slotId, clinicId }).select('doctorId startAt').lean();
    if (!slot) return null;
    const { timeZone, clinicName } = await clinicTimeZone(clinicId);
    const date = localDateString(slot.startAt, timeZone);
    const waiting = await WaitlistEntry.find({ clinicId, doctorId: slot.doctorId, date, status: { $in: ['waiting', 'notified'] } }).lean();
    if (!waiting.length) return { date, notified: 0, emailsSent: 0, emailFailures: [] };

    const doctor = await Doctor.findById(slot.doctorId).select('userId').populate({ path: 'userId', select: 'fullName' }).lean() as any;
    const doctorName = doctor?.userId?.fullName ?? 'your doctor';
    const p = localParts(slot.startAt, timeZone);
    const time = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
    const link = `${env.APP_ORIGIN ?? env.CLIENT_ORIGIN ?? ''}/portal`;
    const title = 'A time opened up';
    const message = `A visit on ${date} with ${doctorName} was cancelled. A ${time} time is free again - book it before someone else does.`;

    const patients = await User.find({ _id: { $in: waiting.map((w) => w.patientId) } }).select('fullName email').lean();
    const byId = new Map(patients.map((u) => [String(u._id), u]));

    await Notification.insertMany(waiting.map((entry) => ({
      clinicId,
      userId: entry.patientId,
      type: 'waitlist_open' as const,
      title,
      message,
      entityType: 'waitlist' as const,
      entityId: entry._id,
    })), { ordered: false }).catch(() => undefined);

    const emailFailures: string[] = [];
    let emailsSent = 0;
    if (isMailConfigured()) {
      for (const entry of waiting) {
        const patient = byId.get(String(entry.patientId));
        if (!patient?.email) continue;
        try {
          await sendMail({
            to: patient.email,
            subject: `A time opened up on ${date} at ${clinicName}`,
            text: [
              `Hello ${(patient.fullName ?? '').trim()},`.trim(),
              '',
              `A visit with ${doctorName} on ${date} was cancelled, so the ${time} time is free again.`,
              `Book it here: ${link}`,
              '',
              'If you no longer need this day, you can remove your place from the waitlist in your portal.',
            ].join('\n'),
          });
          emailsSent += 1;
        } catch (error) {
          emailFailures.push(error instanceof Error ? error.message : String(error));
        }
      }
    }

    await WaitlistEntry.updateMany(
      { _id: { $in: waiting.map((w) => w._id) } },
      { $set: { status: 'notified', notifiedAt: new Date() }, $inc: { noticeCount: 1 } },
    );
    return { date, notified: waiting.length, emailsSent, emailFailures };
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') console.warn('Waitlist notice could not be sent:', error);
    return null;
  }
}

/** The slot a reschedule frees up is read before the move, so the notice can be sent after it succeeds. */
export async function slotIdOfAppointment(clinicId: string, appointmentId: string) {
  const { Appointment } = await import('../appointments/appointment.model.js');
  const appointment = await Appointment.findOne({ _id: appointmentId, clinicId }).select('timeSlotId').lean();
  return appointment ? String(appointment.timeSlotId) : null;
}

export async function markBooked(clinicId: string, patientId: string, doctorId: string, startAt: Date) {
  const { timeZone } = await clinicTimeZone(clinicId);
  const date = localDateString(startAt, timeZone);
  await WaitlistEntry.updateMany(
    { clinicId, patientId, doctorId, date, status: { $in: ['waiting', 'notified'] } },
    { $set: { status: 'booked' } },
  ).catch(() => undefined);
}

export function isObjectId(id: string) { return mongoose.isValidObjectId(id); }
