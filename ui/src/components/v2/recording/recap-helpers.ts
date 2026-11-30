/**
 * Pure helpers behind the recap (spec 005, Story 1): chapters, key topics, and
 * the highlights and insights grouped by what they are. No React, so the
 * grouping rules are unit-tested on their own.
 */
import { isValidMoment, type SourceQuoteView } from '@/lib/source-quote';

// ── types ───────────────────────────────────────────────────────────────────

export interface Chapter {
  id: string;
  startTime: number;
  endTime: number;
  title: string;
  description: string | null;
}

export interface KeyTopic {
  topic: string;
  importance: number | null;
  context: string | null;
}

/** A highlight as `GET /api/recordings/[id]` returns it (contract C5). */
export interface HighlightLike {
  id: string;
  type: string;
  content: string;
  timestamp?: number | null;
  evidenceRefs?: unknown;
}

/** An insight as the recap panel takes it (the route has already attached `sourceQuote`). */
export interface InsightLike {
  id: string;
  type: string;
  content: string;
  severity?: 'high' | 'medium' | 'low' | null;
  sourceQuote?: SourceQuoteView | null;
}

export type RecapGroupId = 'decisions' | 'actions' | 'risks' | 'questions' | 'keyPoints';

export const RECAP_GROUP_LABELS: Record<RecapGroupId, string> = {
  decisions: 'Decisions',
  actions: 'Actions and commitments',
  risks: 'Risks and blockers',
  questions: 'Open questions',
  keyPoints: 'Key points',
};

const GROUP_ORDER: RecapGroupId[] = ['decisions', 'actions', 'risks', 'questions', 'keyPoints'];

/** What a recap item shows under its sentence: the words, who said them, and when. */
export interface RecapEvidence {
  quote: string | null;
  state: SourceQuoteView['state'];
  speaker: string | null;
  /** Seconds into the recording; null when the item has no usable moment. */
  saidAt: number | null;
  segmentId: string | null;
}

export interface RecapItem {
  id: string;
  group: RecapGroupId;
  /** The original type ("decision", "blocker"...). */
  type: string;
  content: string;
  severity: 'high' | 'medium' | 'low' | null;
  source: 'highlight' | 'insight';
  evidence: RecapEvidence | null;
}

export interface RecapGroup {
  id: RecapGroupId;
  label: string;
  items: RecapItem[];
}

// ── formatting ──────────────────────────────────────────────────────────────

/** 252.4 -> "04:12"; 5370 -> "1:29:30". Anything that is not a non-negative number is "00:00". */
export function clock(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

// ── normalising the API payload ─────────────────────────────────────────────

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

/** `analysis.importantSegments` -> chapters in meeting order. Rows without a title or a start are dropped. */
export function normalizeChapters(raw: unknown): Chapter[] {
  if (!Array.isArray(raw)) return [];
  const chapters: Chapter[] = [];
  raw.forEach((row, i) => {
    if (!row || typeof row !== 'object') return;
    const r = row as Record<string, unknown>;
    const title = str(r.title);
    const start = num(r.startTime);
    if (!title || start === null || start < 0) return;
    const end = num(r.endTime);
    chapters.push({
      id: typeof r.id === 'string' ? r.id : `chapter-${i}`,
      startTime: start,
      endTime: end !== null && end > start ? end : start,
      title,
      description: str(r.description),
    });
  });
  return chapters.sort((a, b) => a.startTime - b.startTime);
}

/** `analysis.summary.keyTopics` -> topics, most important first (stable for equal importance). */
export function normalizeKeyTopics(raw: unknown): KeyTopic[] {
  if (!Array.isArray(raw)) return [];
  const topics: KeyTopic[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const topic = str(r.topic);
    if (!topic) continue;
    topics.push({ topic, importance: num(r.importance), context: str(r.context) });
  }
  return topics
    .map((t, i) => ({ t, i }))
    .sort((a, b) => (b.t.importance ?? -1) - (a.t.importance ?? -1) || a.i - b.i)
    .map(({ t }) => t);
}

// ── grouping ────────────────────────────────────────────────────────────────

export function recapGroupOf(type: string): RecapGroupId {
  switch (type.toLowerCase()) {
    case 'decision':
    case 'agreement':
      return 'decisions';
    case 'commitment':
    case 'action':
    case 'action_item':
    case 'task':
      return 'actions';
    case 'risk':
    case 'blocker':
      return 'risks';
    case 'question':
      return 'questions';
    default:
      return 'keyPoints';
  }
}

/** Letters and digits of any script, lower-cased: "Ship it." and "ship it" match; two Devanagari sentences do not collapse. */
const normalizeText = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The first usable evidence ref of a highlight: quote, moment and (when bound) the transcript line. */
export function evidenceFromHighlight(h: HighlightLike, speakerBySegment?: ReadonlyMap<string, string>): RecapEvidence | null {
  const refs = Array.isArray(h.evidenceRefs) ? h.evidenceRefs : [];
  for (const ref of refs) {
    if (!ref || typeof ref !== 'object') continue;
    const r = ref as Record<string, unknown>;
    const quote = str(r.quote);
    const timestamp = isValidMoment(r.timestamp) ? r.timestamp : null;
    const segmentId = typeof r.segmentId === 'string' && r.segmentId ? r.segmentId : null;
    if (!quote && timestamp === null && !segmentId) continue;
    const state: RecapEvidence['state'] = !quote ? 'moment_only' : r.match === 'not_found' ? 'unverified' : 'verified';
    return {
      quote,
      state,
      speaker: segmentId ? (speakerBySegment?.get(segmentId) ?? null) : null,
      saidAt: timestamp ?? (isValidMoment(h.timestamp) ? h.timestamp : null),
      segmentId,
    };
  }
  if (isValidMoment(h.timestamp)) return { quote: null, state: 'moment_only', speaker: null, saidAt: h.timestamp, segmentId: null };
  return null;
}

export function evidenceFromInsight(i: InsightLike): RecapEvidence | null {
  const view = i.sourceQuote;
  if (!view) return null;
  const saidAt = isValidMoment(view.momentSeconds) ? view.momentSeconds : null;
  if (!view.quote && saidAt === null) return null;
  return { quote: view.quote, state: view.state, speaker: view.speaker, saidAt, segmentId: view.segmentId };
}

/**
 * Highlights and insights grouped into Decisions, Actions and commitments, Risks
 * and blockers, Open questions and Key points. Within a group the items run in
 * meeting order (those with no moment last). The same statement found as both a
 * highlight and an insight appears once, keeping the copy that knows when it was said.
 */
export function groupRecapItems(
  highlights: readonly HighlightLike[],
  insights: readonly InsightLike[],
  speakerBySegment?: ReadonlyMap<string, string>,
): RecapGroup[] {
  const items: RecapItem[] = [
    ...insights.map<RecapItem>((i) => ({
      id: i.id,
      group: recapGroupOf(i.type),
      type: i.type,
      content: i.content,
      severity: i.severity ?? null,
      source: 'insight',
      evidence: evidenceFromInsight(i),
    })),
    ...highlights.map<RecapItem>((h) => ({
      id: h.id,
      group: recapGroupOf(h.type),
      type: h.type,
      content: h.content,
      severity: null,
      source: 'highlight',
      evidence: evidenceFromHighlight(h, speakerBySegment),
    })),
  ];

  const seen = new Map<string, RecapItem>();
  const kept: RecapItem[] = [];
  for (const item of items) {
    if (!item.content.trim()) continue;
    const norm = normalizeText(item.content);
    // Nothing left to compare (only symbols): never merge on an empty key.
    const key = norm ? `${item.group}:${norm}` : `${item.group}:id:${item.source}:${item.id}`;
    const earlier = seen.get(key);
    if (!earlier) {
      seen.set(key, item);
      kept.push(item);
    } else if (earlier.evidence?.saidAt == null && item.evidence?.saidAt != null) {
      kept[kept.indexOf(earlier)] = item;
      seen.set(key, item);
    }
  }

  return GROUP_ORDER.map((id) => ({
    id,
    label: RECAP_GROUP_LABELS[id],
    items: kept
      .filter((k) => k.group === id)
      .map((k, i) => ({ k, i }))
      .sort((a, b) => (a.k.evidence?.saidAt ?? Infinity) - (b.k.evidence?.saidAt ?? Infinity) || a.i - b.i)
      .map(({ k }) => k),
  })).filter((g) => g.items.length > 0);
}

// ── chapters in the transcript ──────────────────────────────────────────────

/** The chapter that is playing at `seconds` (the last one that has started), or -1 before the first. */
export function chapterIndexAt(chapters: readonly Chapter[], seconds: number): number {
  let found = -1;
  for (let i = 0; i < chapters.length; i++) {
    if (chapters[i].startTime <= seconds) found = i;
    else break;
  }
  return found;
}

/**
 * Where the transcript shows a chapter divider: a map from the id of the first
 * line of each chapter to that chapter. A line carries at most one divider; a
 * chapter that starts after the last line gets none.
 */
export function chapterDividers(chapters: readonly Chapter[], lines: ReadonlyArray<{ id: string; startTime: number }>): Map<string, Chapter> {
  const result = new Map<string, Chapter>();
  let from = 0;
  for (const chapter of chapters) {
    let at = -1;
    for (let i = from; i < lines.length; i++) {
      if (lines[i].startTime >= chapter.startTime - 0.5) {
        at = i;
        break;
      }
    }
    if (at === -1) break;
    result.set(lines[at].id, chapter);
    from = at + 1;
  }
  return result;
}
