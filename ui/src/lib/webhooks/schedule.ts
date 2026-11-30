/**
 * The webhook retry schedule: the one place the numbers live.
 *
 * Every customer-visible statement about retries (the Settings copy, the docs
 * snippet, the landing page) is generated from or asserted against this file,
 * so a change here is a change to what Spreix promises. Chosen by the product
 * owner on 2026-10-08: eight attempts over about a day, the first retry within
 * a minute, gaps growing to hours.
 *
 * The schedule is a pure function of (attempts made, time of that attempt), so
 * the whole 22-hour behaviour is tested with an injected clock and no sleeping.
 */

/** Attempts in total, the first included. */
export const MAX_ATTEMPTS = 8;

/** Wait after failed attempt n (1-based) before attempt n + 1. No jitter: deterministic gaps keep it testable. */
export const RETRY_GAPS_MS: readonly number[] = [
  60_000, //          1 minute
  5 * 60_000, //      5 minutes
  15 * 60_000, //     15 minutes
  3_600_000, //       1 hour
  3 * 3_600_000, //   3 hours
  6 * 3_600_000, //   6 hours
  12 * 3_600_000, //  12 hours
];

/** Finished deliveries (and their stored payloads) are kept this long. */
export const WEBHOOK_LOG_RETENTION_DAYS = 30;

/**
 * How long one claimed attempt may run before another process may take it
 * over. The request itself times out after 5 s; this absorbs a slow database
 * write and a process that died mid-attempt.
 */
export const LEASE_MS = 90_000;

/**
 * When attempt `attemptsMade + 1` is due, given that attempt `attemptsMade`
 * failed at `now`. Null when attempts are used up (or none has been made).
 */
export function nextAttemptAt(attemptsMade: number, now: Date): Date | null {
  if (attemptsMade < 1 || attemptsMade >= MAX_ATTEMPTS) return null;
  const gap = RETRY_GAPS_MS[attemptsMade - 1];
  return gap === undefined ? null : new Date(now.getTime() + gap);
}

function humanise(ms: number): string {
  const minutes = ms / 60_000;
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'}`;
  const hours = minutes / 60;
  return `${hours} hour${hours === 1 ? '' : 's'}`;
}

/**
 * The sentence customers read. Built from the table above.
 * "about a day" is asserted to be true by the bounds in schedule.test.ts
 * (the whole schedule spans between 20 and 24 hours).
 */
export function describeRetryWindow(): string {
  const gaps = RETRY_GAPS_MS.map(humanise).join(', ');
  return `A failed delivery is retried up to ${MAX_ATTEMPTS} attempts in total over about a day, after ${gaps}.`;
}
