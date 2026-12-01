import { describe, expect, it } from 'vitest';
import { slotMatchesActiveSchedule, type ScheduleWindow } from './schedule-availability.js';

const mondayMorning: ScheduleWindow = {
  dayOfWeek: 1,
  startTime: '09:00',
  endTime: '12:00',
  slotDurationMinutes: 30,
  isActive: true,
};

describe('slot and active schedule consistency', () => {
  it('accepts an exact slot inside the current active schedule', () => {
    expect(slotMatchesActiveSchedule({
      startAt: new Date('2026-11-02T09:30:00.000Z'),
      endAt: new Date('2026-11-02T10:00:00.000Z'),
    }, [mondayMorning])).toBe(true);
  });

  it('rejects slots outside working hours or with a stale duration', () => {
    expect(slotMatchesActiveSchedule({
      startAt: new Date('2026-11-02T08:30:00.000Z'),
      endAt: new Date('2026-11-02T09:00:00.000Z'),
    }, [mondayMorning])).toBe(false);
    expect(slotMatchesActiveSchedule({
      startAt: new Date('2026-11-02T09:30:00.000Z'),
      endAt: new Date('2026-11-02T10:15:00.000Z'),
    }, [mondayMorning])).toBe(false);
  });

  it('rejects slots after a schedule has been paused or on the wrong weekday', () => {
    expect(slotMatchesActiveSchedule({
      startAt: new Date('2026-11-02T09:30:00.000Z'),
      endAt: new Date('2026-11-02T10:00:00.000Z'),
    }, [{ ...mondayMorning, isActive: false }])).toBe(false);
    expect(slotMatchesActiveSchedule({
      startAt: new Date('2026-11-03T09:30:00.000Z'),
      endAt: new Date('2026-11-03T10:00:00.000Z'),
    }, [mondayMorning])).toBe(false);
  });

  it('rejects slots with seconds or millisecond offsets', () => {
    expect(slotMatchesActiveSchedule({
      startAt: new Date('2026-11-02T09:30:10.000Z'),
      endAt: new Date('2026-11-02T10:00:10.000Z'),
    }, [mondayMorning])).toBe(false);
  });

  it('rejects invalid and cross-midnight slot ranges', () => {
    expect(slotMatchesActiveSchedule({
      startAt: new Date('invalid'),
      endAt: new Date('2026-11-02T10:00:00.000Z'),
    }, [mondayMorning])).toBe(false);
    expect(slotMatchesActiveSchedule({
      startAt: new Date('2026-11-02T23:30:00.000Z'),
      endAt: new Date('2026-11-03T00:00:00.000Z'),
    }, [mondayMorning])).toBe(false);
  });
});
