export function parseUtcDateOnly(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return date;
}

export function isValidSlotGenerationRange(from: Date, to: Date, maxDays = 31) {
  const dayMs = 24 * 60 * 60 * 1000;
  const fromTime = from.getTime();
  const toTime = to.getTime();
  if (!Number.isFinite(fromTime) || !Number.isFinite(toTime) || fromTime > toTime) return false;
  if (fromTime % dayMs !== 0 || toTime % dayMs !== 0) return false;
  return (toTime - fromTime) / dayMs < maxDays;
}
