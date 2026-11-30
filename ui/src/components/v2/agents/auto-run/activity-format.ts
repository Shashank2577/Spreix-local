/**
 * Plain-language formatting for the auto-run activity views (spec 001 FR-018,
 * FR-019). Pure, so the sentences a person reads about cost and time are tested.
 */

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "No AI actions" / "1 AI action (the run)" / "3 AI actions (1 for the run, 2 for sending)". */
export function describeCost(aiActions: number, breakdown: { run: number; delivery: number }): string {
  if (aiActions === 0) return 'No AI actions used';
  const parts: string[] = [];
  if (breakdown.run > 0) parts.push(`${breakdown.run} for the run`);
  if (breakdown.delivery > 0) parts.push(`${breakdown.delivery} for sending`);
  const detail = parts.length > 0 && !(breakdown.delivery === 0 && breakdown.run === aiActions && aiActions === 1) ? ` (${parts.join(', ')})` : '';
  return `${plural(aiActions, 'AI action')}${detail}`;
}

/** The billing month key 'YYYY-MM' (UTC, like the usage ledger) for a date. */
export function periodKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** The current month and the `count - 1` before it, newest first, with a readable label. */
export function periodOptions(now: Date, count = 6): Array<{ key: string; label: string }> {
  const out: Array<{ key: string; label: string }> = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push({
      key: periodKey(d),
      label: new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d),
    });
  }
  return out;
}

/** "14 drafts waiting for review - the oldest for 3 days", or null when none wait. */
export function describeWaiting(waiting: number, oldestWaitingAt: string | null, now: Date = new Date()): string | null {
  if (waiting <= 0) return null;
  const base = `${plural(waiting, 'draft')} waiting for review`;
  if (!oldestWaitingAt) return base;
  const hours = Math.max(0, Math.floor((now.getTime() - new Date(oldestWaitingAt).getTime()) / 3_600_000));
  const age = hours < 1 ? 'less than an hour' : hours < 48 ? plural(hours, 'hour') : plural(Math.floor(hours / 24), 'day');
  return `${base} - the oldest for ${age}`;
}
