import { localParts, minutesOfDay } from '../../utils/timezone.js';

export interface ScheduleWindow {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  slotDurationMinutes: number;
  isActive: boolean;
}

export interface SlotWindow {
  startAt: Date;
  endAt: Date;
}

/** Schedules are wall-clock times in the clinic timezone; slots are UTC instants. */
export function slotMatchesActiveSchedule(slot: SlotWindow, schedules: ScheduleWindow[], timeZone = 'UTC') {
  const startAt = new Date(slot.startAt);
  const endAt = new Date(slot.endAt);
  if (!Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime()) || endAt <= startAt) return false;
  if (startAt.getUTCSeconds() !== 0 || startAt.getUTCMilliseconds() !== 0 || endAt.getUTCSeconds() !== 0 || endAt.getUTCMilliseconds() !== 0) return false;
  const start = localParts(startAt, timeZone);
  const end = localParts(endAt, timeZone);
  if (start.year !== end.year || start.month !== end.month || start.day !== end.day) return false;
  const startMinute = minutesOfDay(start);
  const endMinute = minutesOfDay(end);
  const duration = (endAt.getTime() - startAt.getTime()) / 60000;
  return schedules.some((schedule) => {
    if (!schedule.isActive || schedule.dayOfWeek !== start.weekday) return false;
    const [startHour, startMinutePart] = schedule.startTime.split(':').map(Number);
    const [endHour, endMinutePart] = schedule.endTime.split(':').map(Number);
    const scheduleStart = startHour * 60 + startMinutePart;
    const scheduleEnd = endHour * 60 + endMinutePart;
    return duration === schedule.slotDurationMinutes && startMinute >= scheduleStart && endMinute <= scheduleEnd;
  });
}
