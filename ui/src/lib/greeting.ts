export type DayPart = 'morning' | 'afternoon' | 'evening';

/**
 * Hour of day (0-23) for `date` in `timeZone`, or in the runtime's local zone
 * when no zone is given. Intl does the zone maths, so DST and half-hour
 * offsets are handled by the platform.
 */
export function hourInZone(date: Date, timeZone?: string): number {
  if (!timeZone) return date.getHours();
  const parts = new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value);
  return hour === 24 ? 0 : hour;
}

/** 05:00-11:59 morning, 12:00-16:59 afternoon, otherwise (17:00-04:59) evening. */
export function dayPart(hour: number): DayPart {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  return 'evening';
}

/** "Good evening, Sam." / "Good evening." when there is no name. */
export function greetingFor(date: Date, name?: string, timeZone?: string): string {
  const part = dayPart(hourInZone(date, timeZone));
  return name ? `Good ${part}, ${name}.` : `Good ${part}.`;
}
