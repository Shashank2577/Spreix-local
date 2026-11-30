/**
 * Analytics reporting windows and time buckets. Pure (no I/O) so the window
 * arithmetic — where every analytics bug used to hide — is unit-tested.
 *
 * Everything is UTC and half-open ([start, end)), matching the SQL, which
 * buckets with date_trunc(unit, created_at AT TIME ZONE 'UTC').
 */

export type AnalyticsPeriod = 'week' | 'month' | 'quarter';
export type BucketUnit = 'day' | 'week';

export const ANALYTICS_PERIODS: readonly AnalyticsPeriod[] = ['week', 'month', 'quarter'];

export function resolvePeriod(
  raw: string | null | undefined,
  fallback: AnalyticsPeriod = 'month',
): AnalyticsPeriod {
  return (ANALYTICS_PERIODS as readonly string[]).includes(raw ?? '')
    ? (raw as AnalyticsPeriod)
    : fallback;
}

export interface AnalyticsWindow {
  period: AnalyticsPeriod;
  /** Current window, [start, end). end is "now". */
  start: Date;
  end: Date;
  /** The comparison window: same length, immediately before (month: the
   *  same elapsed span of the previous calendar month). */
  previousStart: Date;
  previousEnd: Date;
  /** Granularity of the activity series. */
  bucket: BucketUnit;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Monday 00:00 UTC of the ISO week containing d — what date_trunc('week') returns. */
export function startOfUtcWeek(d: Date): Date {
  const day = startOfUtcDay(d);
  const offset = (day.getUTCDay() + 6) % 7; // Mon=0 … Sun=6
  return new Date(day.getTime() - offset * DAY_MS);
}

export function analyticsWindow(period: AnalyticsPeriod, now: Date): AnalyticsWindow {
  const end = now;
  if (period === 'week') {
    // The last 7 calendar days including today: 7 daily bars.
    const start = new Date(startOfUtcDay(now).getTime() - 6 * DAY_MS);
    const length = end.getTime() - start.getTime();
    return {
      period,
      start,
      end,
      previousStart: new Date(start.getTime() - length),
      previousEnd: start,
      bucket: 'day',
    };
  }
  if (period === 'quarter') {
    // Rolling 90 days, in weekly bars (90 daily bars are unreadable).
    const start = new Date(startOfUtcDay(now).getTime() - 89 * DAY_MS);
    const length = end.getTime() - start.getTime();
    return {
      period,
      start,
      end,
      previousStart: new Date(start.getTime() - length),
      previousEnd: start,
      bucket: 'week',
    };
  }
  // month: month-to-date, compared with the same elapsed span of last month
  // (never more than the whole of last month).
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const previousStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const elapsed = end.getTime() - start.getTime();
  const previousEnd = new Date(Math.min(previousStart.getTime() + elapsed, start.getTime()));
  return { period, start, end, previousStart, previousEnd, bucket: 'day' };
}

/** YYYY-MM-DD of a UTC instant — the same text to_char(…,'YYYY-MM-DD') yields. */
export function utcDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Every bucket key in the window, oldest first. The SQL only returns buckets
 * that have rows; the series is zero-filled from this so the chart has a bar
 * (possibly empty) for every day/week instead of silently skipping gaps.
 */
export function bucketKeys(window: Pick<AnalyticsWindow, 'start' | 'end' | 'bucket'>): string[] {
  const step = window.bucket === 'week' ? 7 * DAY_MS : DAY_MS;
  let cursor = window.bucket === 'week' ? startOfUtcWeek(window.start) : startOfUtcDay(window.start);
  const keys: string[] = [];
  while (cursor.getTime() < window.end.getTime()) {
    keys.push(utcDateKey(cursor));
    cursor = new Date(cursor.getTime() + step);
  }
  return keys;
}

/** The first day of each of the last `count` UTC months (oldest first), as YYYY-MM. */
export function monthKeys(now: Date, count: number): string[] {
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    keys.push(d.toISOString().slice(0, 7));
  }
  return keys;
}

/** "Oct 2026" for "2026-10". */
export function monthLabel(key: string): string {
  const [year, month] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Period-over-period change, in whole percent. */
export function percentChange(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 100);
}
