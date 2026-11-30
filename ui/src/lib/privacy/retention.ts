/**
 * Recording-retention policy helpers shared by the settings API and UI.
 *
 * The rule here MUST match the worker's parseRetentionDays
 * (services/worker/src/lib/retention/retention-sweep.ts): a positive integer
 * is a policy; anything else (null, 0, missing, garbage) means "keep forever".
 */

export const MIN_RETENTION_DAYS = 1;
export const MAX_RETENTION_DAYS = 3650;

export function readRetentionDays(settings: unknown): number | null {
  if (!settings || typeof settings !== 'object') return null;
  const v = (settings as Record<string, unknown>).retentionDays;
  return typeof v === 'number' && Number.isInteger(v) && v >= MIN_RETENTION_DAYS ? v : null;
}

export function isValidRetentionDays(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= MIN_RETENTION_DAYS &&
      value <= MAX_RETENTION_DAYS)
  );
}
