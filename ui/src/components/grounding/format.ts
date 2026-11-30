import type { GroundedCitation } from '@/lib/grounding/types';

/** 252.4 -> "4:12"; 5370 -> "1:29:30". */
export function formatMoment(seconds: number): string {
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** "2 Oct 2026" (UTC, the same day the prompt and the stored date use). */
export function formatMeetingDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** The accessible name of a citation chip or row: "Source 1: Priya Raman at 4:12". */
export function citationLabel(c: GroundedCitation): string {
  if (c.status === 'source_unavailable') return `Source ${c.marker}: no longer available`;
  const at = typeof c.startSeconds === 'number' ? ` at ${formatMoment(c.startSeconds)}` : '';
  if (c.sourceType === 'memory') {
    if (c.document && !c.meeting) return `Source ${c.marker}: Project memory from ${c.document.name}`;
    const title = c.meeting?.title ?? 'a meeting';
    return `Source ${c.marker}: ${typeof c.startSeconds === 'number' ? `${title}${at}` : `Meeting summary of ${title}`}`;
  }
  if (c.sourceType === 'screen_capture') return `Source ${c.marker}: Screen capture${at}`;
  if (c.document) return `Source ${c.marker}: ${c.document.name}`;
  const who = c.speaker ?? c.meeting?.title ?? 'Meeting';
  return `Source ${c.marker}: ${who}${at}`;
}

/**
 * The heading of a memory or screen-capture source row. A memory that comes from
 * a meeting is the meeting's own analysis (spec 005): it reads as the meeting -
 * "Pricing review at 4:12, 22 Jul 2026" when it points at a moment (a chapter or
 * an insight), "Meeting summary - Pricing review, 22 Jul 2026" when it does not.
 * Only a memory from a document keeps the "Project memory" wording.
 * Null for transcript and document citations, which keep their own heading.
 */
export function citationHeading(c: GroundedCitation): string | null {
  if (c.sourceType === 'memory') {
    if (c.document && !c.meeting) return `Project memory - from ${c.document.name}`;
    const date = formatMeetingDate(c.meeting?.date);
    const title = c.meeting?.title ?? 'Untitled meeting';
    if (typeof c.startSeconds === 'number') return `${title} at ${formatMoment(c.startSeconds)}${date ? `, ${date}` : ''}`;
    return `Meeting summary - ${title}${date ? `, ${date}` : ''}`;
  }
  if (c.sourceType === 'screen_capture') {
    const at = typeof c.startSeconds === 'number' ? ` at ${formatMoment(c.startSeconds)}` : '';
    return `Screen capture - ${c.meeting?.title ?? 'Untitled meeting'}${at}`;
  }
  return null;
}

/** The in-page target of a citation link: the `t` and `seg` query parameters. */
export function citationTarget(c: Pick<GroundedCitation, 'href' | 'startSeconds'>): { seconds: number | null; segmentId: string | null } {
  let segmentId: string | null = null;
  if (c.href) {
    try {
      segmentId = new URL(c.href, 'http://local').searchParams.get('seg');
    } catch {
      segmentId = null;
    }
  }
  return { seconds: typeof c.startSeconds === 'number' ? c.startSeconds : null, segmentId };
}
