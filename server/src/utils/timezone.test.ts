import { describe, expect, it } from 'vitest';
import { isValidTimeZone, localParts, zonedWallTimeToUtc } from './timezone.js';
import { slotMatchesActiveSchedule } from '../modules/schedules/schedule-availability.js';

describe('timezone helpers', () => {
  it('validates IANA identifiers', () => {
    expect(isValidTimeZone('Africa/Cairo')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });
  it('converts wall time to UTC across DST (New York)', () => {
    expect(zonedWallTimeToUtc(2026, 1, 15, 9, 0, 'America/New_York')!.toISOString()).toBe('2026-01-15T14:00:00.000Z'); // EST UTC-5
    expect(zonedWallTimeToUtc(2026, 7, 15, 9, 0, 'America/New_York')!.toISOString()).toBe('2026-07-15T13:00:00.000Z'); // EDT UTC-4
  });
  it('returns null for a wall time that does not exist (spring-forward gap)', () => {
    expect(zonedWallTimeToUtc(2026, 3, 8, 2, 30, 'America/New_York')).toBeNull();
  });
  it('picks the first occurrence of an ambiguous wall time (fall-back overlap)', () => {
    expect(zonedWallTimeToUtc(2026, 11, 1, 1, 30, 'America/New_York')!.toISOString()).toBe('2026-11-01T05:30:00.000Z');
  });
  it('round-trips through localParts including weekday', () => {
    const d = zonedWallTimeToUtc(2026, 12, 1, 9, 0, 'Africa/Cairo')!;
    const p = localParts(d, 'Africa/Cairo');
    expect([p.year, p.month, p.day, p.hour, p.minute, p.weekday]).toEqual([2026, 12, 1, 9, 0, 2]); // Tuesday
  });
  it('schedule matching evaluates wall time in the clinic zone, not UTC', () => {
    const schedule = [{ dayOfWeek: 2, startTime: '09:00', endTime: '12:00', slotDurationMinutes: 30, isActive: true }];
    const start = zonedWallTimeToUtc(2026, 12, 1, 9, 0, 'Africa/Cairo')!; // 07:00 UTC in winter
    const slot = { startAt: start, endAt: new Date(start.getTime() + 30 * 60000) };
    expect(slotMatchesActiveSchedule(slot, schedule, 'Africa/Cairo')).toBe(true);
    expect(slotMatchesActiveSchedule(slot, schedule, 'UTC')).toBe(false);
  });
});
