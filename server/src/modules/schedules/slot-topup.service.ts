import { Clinic, ClinicMembership } from '../tenancy/tenancy.models.js';
import { Doctor } from '../doctors/doctor.model.js';
import { DoctorSchedule } from './schedule.model.js';
import { TimeSlot } from '../appointments/slot.model.js';
import { localParts } from '../../utils/timezone.js';
import { generateSlotsForDoctor } from './slot-generation.service.js';

/** How far ahead the calendar is kept. A month is the most the admin generator allows in one range. */
const WINDOW_DAYS = 30;
/** Top up once a doctor's furthest free slot is closer than this. Three weeks leaves a week of slack. */
const MIN_HORIZON_DAYS = 21;
const DAY_MS = 86400000;

export interface SlotTopUpRun {
  clinics: number;
  doctorsChecked: number;
  doctorsToppedUp: number;
  doctorsSkipped: number;
  candidates: number;
  skippedDuplicates: number;
  failures: { doctorId: string; clinicId: string; message: string }[];
}

/** The clinic-local calendar day `now` falls on, as a UTC midnight the generator understands. */
export function clinicToday(now: Date, timeZone: string) {
  const p = localParts(now, timeZone);
  return new Date(Date.UTC(p.year, p.month - 1, p.day));
}

/**
 * Keeps every bookable doctor's calendar topped up, so a patient never opens the booking page onto an
 * empty month. Runs on the same cron mechanism as the reminders, once a day. It only ever adds slots and
 * the generator dedupes, so overlapping or repeated runs are harmless.
 */
export async function topUpUpcomingSlots(options: { now?: Date; windowDays?: number; minHorizonDays?: number } = {}): Promise<SlotTopUpRun> {
  const now = options.now ?? new Date();
  const windowDays = options.windowDays ?? WINDOW_DAYS;
  const minHorizonDays = options.minHorizonDays ?? MIN_HORIZON_DAYS;
  const run: SlotTopUpRun = { clinics: 0, doctorsChecked: 0, doctorsToppedUp: 0, doctorsSkipped: 0, candidates: 0, skippedDuplicates: 0, failures: [] };

  const clinics = await Clinic.find({ status: 'active' }).select('name timezone').lean();
  run.clinics = clinics.length;

  for (const clinic of clinics) {
    const timezone = clinic.timezone ?? 'UTC';
    const doctorUserIds = await ClinicMembership.find({ clinicId: clinic._id, role: 'doctor', status: 'active' }).distinct('userId');
    if (!doctorUserIds.length) continue;
    const doctors = await Doctor.find({ userId: { $in: doctorUserIds }, isAcceptingAppointments: true }).select('_id').lean();

    for (const doctor of doctors) {
      run.doctorsChecked += 1;
      if (!(await DoctorSchedule.exists({ clinicId: clinic._id, doctorId: doctor._id, isActive: true }))) { run.doctorsSkipped += 1; continue; }
      try {
        const furthest = await TimeSlot.findOne({ clinicId: clinic._id, doctorId: doctor._id, status: 'available', startAt: { $gte: now } })
          .sort({ startAt: -1 }).select('startAt').lean();
        const horizonDays = furthest ? (new Date(furthest.startAt).getTime() - now.getTime()) / DAY_MS : 0;
        if (horizonDays >= minHorizonDays) { run.doctorsSkipped += 1; continue; }

        const from = clinicToday(now, timezone);
        const to = new Date(from.getTime() + windowDays * DAY_MS);
        const result = await generateSlotsForDoctor({ clinicId: clinic._id, doctorId: doctor._id, from, to, timezone, now });
        run.doctorsToppedUp += 1;
        run.candidates += result.candidates;
        run.skippedDuplicates += result.skippedDuplicates;
      } catch (error) {
        run.failures.push({ doctorId: String(doctor._id), clinicId: String(clinic._id), message: error instanceof Error ? error.message : String(error) });
      }
    }
  }
  return run;
}
