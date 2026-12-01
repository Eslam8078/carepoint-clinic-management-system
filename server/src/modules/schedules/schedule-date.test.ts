import { describe, expect, it } from 'vitest';
import { isValidSlotGenerationRange, parseUtcDateOnly } from './schedule-date.js';

describe('schedule date validation', () => {
  it('parses real UTC calendar dates', () => {
    expect(parseUtcDateOnly('2026-11-03')?.toISOString()).toBe('2026-11-03T00:00:00.000Z');
  });

  it('rejects impossible dates and non-date values', () => {
    expect(parseUtcDateOnly('2026-02-31')).toBeNull();
    expect(parseUtcDateOnly('2026-2-03')).toBeNull();
    expect(parseUtcDateOnly('tomorrow')).toBeNull();
  });

  it('accepts an inclusive range of up to 31 calendar days', () => {
    const from = parseUtcDateOnly('2026-11-01')!;
    expect(isValidSlotGenerationRange(from, parseUtcDateOnly('2026-12-01')!)).toBe(true);
  });

  it('rejects ranges longer than 31 days and reversed ranges', () => {
    const from = parseUtcDateOnly('2026-11-01')!;
    expect(isValidSlotGenerationRange(from, parseUtcDateOnly('2026-12-02')!)).toBe(false);
    expect(isValidSlotGenerationRange(parseUtcDateOnly('2026-12-01')!, from)).toBe(false);
  });
});
