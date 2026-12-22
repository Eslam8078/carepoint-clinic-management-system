import { DoctorSchedule } from './schedule.model.js';
import { TimeSlot } from '../appointments/slot.model.js';
import { localParts, zonedWallTimeToUtc } from '../../utils/timezone.js';

export interface SlotGenerationResult { candidates: number; skippedDuplicates: number }

/**
 * Turns a doctor's active weekly schedules into bookable slots for the calendar dates in [from, to].
 * Both bounds are UTC midnights standing for clinic-local calendar days. Wall-clock times are read in the
 * clinic timezone, so DST days are handled by the converter rather than by arithmetic on the hour.
 * Every insert is an upsert keyed on (clinic, doctor, startAt), so running the same range twice adds nothing.
 */
export async function generateSlotsForDoctor(input: {
  clinicId: unknown;
  doctorId: unknown;
  from: Date;
  to: Date;
  timezone: string;
  now?: Date;
}): Promise<SlotGenerationResult> {
  const { clinicId, doctorId, from, to, timezone } = input;
  const now = input.now ?? new Date();
  const schedules = await DoctorSchedule.find({ clinicId, doctorId, isActive: true }).lean();
  const operations: any[] = [];
  for (let day = new Date(from); day <= to; day = new Date(day.getTime() + 86400000)) {
    const y = day.getUTCFullYear(); const mo = day.getUTCMonth() + 1; const d = day.getUTCDate();
    const weekday = day.getUTCDay(); // calendar weekday of this local date
    for (const schedule of schedules.filter(s => s.dayOfWeek === weekday)) {
      const [sh, sm] = schedule.startTime.split(':').map(Number); const [eh, em] = schedule.endTime.split(':').map(Number);
      const startUtc = zonedWallTimeToUtc(y, mo, d, sh, sm, timezone);
      const endUtc = zonedWallTimeToUtc(y, mo, d, eh, em, timezone);
      if (!startUtc || !endUtc) continue; // wall time falls in a DST gap: skip rather than invent a time
      const step = schedule.slotDurationMinutes * 60000;
      for (let cursor = startUtc.getTime(); cursor + step <= endUtc.getTime(); cursor += step) {
        const slotStart = new Date(cursor); const slotEnd = new Date(cursor + step);
        const p = localParts(slotStart, timezone);
        if (p.year !== y || p.month !== mo || p.day !== d) continue;
        if (slotStart > now) {
          operations.push({
            updateOne: {
              filter: { clinicId, doctorId, startAt: slotStart },
              update: { $setOnInsert: { clinicId, doctorId, startAt: slotStart, endAt: slotEnd, status: 'available' } },
              upsert: true,
            },
          });
        }
      }
    }
  }
  let conflicts = 0;
  if (operations.length) {
    try {
      await TimeSlot.bulkWrite(operations, { ordered: false });
    } catch (error: any) {
      // Duplicate key = the doctor already has a slot at that instant (possibly in another clinic): never overwrite it.
      const writeErrors = error?.writeErrors ?? error?.result?.getWriteErrors?.() ?? [];
      if (error?.code !== 11000 && !writeErrors.length) throw error;
      conflicts = writeErrors.length || 1;
      if (writeErrors.some((e: any) => (e.code ?? e.err?.code) !== 11000)) throw error;
    }
  }
  return { candidates: operations.length, skippedDuplicates: conflicts };
}
