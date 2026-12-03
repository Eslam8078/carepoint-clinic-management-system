import { Appointment } from './appointment.model.js';
import { HttpError } from '../../utils/httpError.js';
import { localParts, zonedWallTimeToUtc } from '../../utils/timezone.js';

export interface QueueStatus {
  position: number | null;
  ahead: number;
  inQueue: boolean;
  serving: boolean;
  doctorName: string;
  startAt: Date;
  status: string;
  estimatedWaitMinutes: number | null;
  queueLength: number;
}

const QUEUE_STATUSES = ['checked_in', 'in_progress'];

/** The patient's place in the doctor's live queue for that clinic day. */
export async function queueForAppointment(clinicId: string, timeZone: string, patientId: string, appointmentId: string): Promise<QueueStatus> {
  const appointment = await Appointment.findOne({ _id: appointmentId, clinicId, patientId })
    .populate({ path: 'doctorId', select: 'consultationDurationMinutes userId', populate: { path: 'userId', select: 'fullName' } })
    .lean();
  if (!appointment) throw new HttpError(404, 'Appointment not found');
  const doctor = appointment.doctorId as unknown as { _id: unknown; consultationDurationMinutes?: number; userId?: { fullName?: string } } | null;
  const doctorName = doctor?.userId?.fullName ?? 'Doctor';
  const duration = doctor?.consultationDurationMinutes ?? 30;

  const startAt = appointment.startAt as Date;
  const p = localParts(startAt, timeZone);
  const dayStart = zonedWallTimeToUtc(p.year, p.month, p.day, 0, 0, timeZone) ?? startAt;
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

  const sameDay = await Appointment.find({
    clinicId,
    doctorId: doctor?._id,
    startAt: { $gte: dayStart, $lt: dayEnd },
    status: { $in: QUEUE_STATUSES },
  }).select('_id startAt status').lean();

  // The patient the doctor is seeing right now comes first, then everyone waiting in time order.
  const rank = (status: string) => (status === 'in_progress' ? 0 : 1);
  const ordered = [...sameDay].sort((a, b) => rank(a.status as string) - rank(b.status as string) || a.startAt.getTime() - b.startAt.getTime() || String(a._id).localeCompare(String(b._id)));
  const index = ordered.findIndex((item) => String(item._id) === String(appointment._id));
  const mine = index >= 0;
  const ahead = mine ? index : 0;
  const inQueue = mine;
  const position = inQueue ? ahead + 1 : null;
  const estimatedWaitMinutes = inQueue ? ahead * duration : null;

  return {
    position,
    ahead,
    inQueue,
    serving: appointment.status === 'in_progress',
    doctorName,
    startAt,
    status: appointment.status as string,
    estimatedWaitMinutes,
    queueLength: sameDay.length,
  };
}
