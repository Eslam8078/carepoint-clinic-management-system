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

function minutesSinceUtcMidnight(date: Date) {
  return date.getUTCHours() * 60 + date.getUTCMinutes();
}

export function slotMatchesActiveSchedule(slot: SlotWindow, schedules: ScheduleWindow[]) {
  const startAt = new Date(slot.startAt);
  const endAt = new Date(slot.endAt);
  if (!Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime()) || endAt <= startAt) return false;
  if (startAt.getUTCSeconds() !== 0 || startAt.getUTCMilliseconds() !== 0 || endAt.getUTCSeconds() !== 0 || endAt.getUTCMilliseconds() !== 0) return false;
  if (startAt.toISOString().slice(0, 10) !== endAt.toISOString().slice(0, 10)) return false;

  const startMinute = minutesSinceUtcMidnight(startAt);
  const endMinute = minutesSinceUtcMidnight(endAt);
  const duration = (endAt.getTime() - startAt.getTime()) / 60000;
  return schedules.some((schedule) => {
    if (!schedule.isActive || schedule.dayOfWeek !== startAt.getUTCDay()) return false;
    const [startHour, startMinutePart] = schedule.startTime.split(':').map(Number);
    const [endHour, endMinutePart] = schedule.endTime.split(':').map(Number);
    const scheduleStart = startHour * 60 + startMinutePart;
    const scheduleEnd = endHour * 60 + endMinutePart;
    return duration === schedule.slotDurationMinutes
      && startMinute >= scheduleStart
      && endMinute <= scheduleEnd;
  });
}
