/**
 * Source quotes: decide whether the words an AI-extracted decision, action or
 * risk cites are really in the transcript, and what the UI may claim about it.
 *
 * Pure and dependency-free (no Node, no Prisma, no React) because this exact
 * file is copied byte-for-byte into services/web (scripts/check-shared-copies.sh
 * fails if the copies drift). Edit services/api/src/lib/source-quote.ts, then
 * copy it over services/web/src/lib/source-quote.ts.
 *
 * Two halves:
 *   - intake (services/api, POST /internal/analyses/:id/results): `buildSegmentIndex`,
 *     `resolveQuote` and `toStoredRef` turn the model's quote into a versioned
 *     reference that points at the real TranscriptSegment row;
 *   - read side (services/web): `buildQuoteView` turns a stored or legacy
 *     reference plus the segment lookup into the single view model that the
 *     meeting page, shared page, exports and slide-over consume.
 *
 * Nothing here ever throws on malformed model output: the worst case is an
 * unverified quote or no quote, never a failed analysis or a crashed page.
 */

// ── constants ───────────────────────────────────────────────────────────────

/** A stored quote is capped so one runaway model answer cannot bloat a row. */
export const MAX_QUOTE_LENGTH = 2000;

/** How far (in normalised characters) the fragments of an ellipsis quote may be apart. */
const ELLIPSIS_WINDOW = 2000;
/** Only the first N boundary-valid occurrences of a quote are considered. */
const MAX_OCCURRENCES = 50;
/** A moment may overshoot the recording by this much (rounding of ASR end times). */
const DURATION_SLACK_SECONDS = 1;

/**
 * What to do with a quote the transcript does not contain. `show-labelled`
 * keeps it visible with an explicit "paraphrase" marker; `hide` drops it and
 * keeps only the jump control when a moment is known. Product decision, one
 * line to change.
 */
export type UnverifiedQuotePolicy = 'show-labelled' | 'hide';
export const UNVERIFIED_QUOTE_POLICY: UnverifiedQuotePolicy = 'show-labelled';

/** The two user-facing markers, shared by UI, Markdown, PDF and CSV. */
export const QUOTE_LABELS = {
  unverified: 'Paraphrase, not verified in transcript',
  edited: 'From the original transcript - this line has since been edited',
} as const;

// ── types ───────────────────────────────────────────────────────────────────

export type QuoteMatch = 'found' | 'not_found';
export type QuoteState = 'verified' | 'edited' | 'unverified' | 'moment_only';

/** One element of AnalysisTask.mentionedAt / Insight.evidenceRefs written by this feature. */
export interface StoredQuoteRef {
  v: 1;
  quote: string;
  timestamp: number | null;
  segmentId: string | null;
  match: QuoteMatch;
}

/** Name fields of a Speaker row; the display name priority is defined by speakerDisplayName. */
export interface SpeakerNames {
  userRenamedTo?: string | null;
  inferredName?: string | null;
  speakerLabel?: string | null;
}

/** What the read side needs to know about a segment (no text: it is not loaded for v1 refs). */
export interface ViewSegment {
  id: string;
  startTime: number;
  editedText?: string | null;
  speaker?: SpeakerNames | null;
}

/** A segment as the matcher sees it: the ORIGINAL text, never the user's edit. */
export interface IndexSegment extends Partial<ViewSegment> {
  startTime: number;
  text: string;
}

interface IndexEntry {
  /** Position in `segments`. */
  segment: number;
  /** [start, end) offsets of this segment's normalised text inside `joined`. */
  start: number;
  end: number;
}

export interface SegmentIndex {
  readonly segments: readonly IndexSegment[];
  readonly joined: string;
  readonly entries: readonly IndexEntry[];
}

export interface QuoteResolution {
  segmentId: string | null;
  timestamp: number | null;
  match: QuoteMatch;
}

export interface SourceQuoteView {
  quote: string | null;
  state: QuoteState;
  momentSeconds: number | null;
  segmentId: string | null;
  speaker: string | null;
}

export interface QuoteLookup {
  /** Segments loaded by id (analysis-scoped by the caller). */
  byId: ReadonlyMap<string, ViewSegment>;
  /** Full-text index, only needed to resolve legacy references. */
  index?: SegmentIndex;
}

export interface MentionLabel {
  quote: string | null;
  momentLabel: string | null;
  unverified: boolean;
}

// ── small helpers ───────────────────────────────────────────────────────────

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** `userRenamedTo || inferredName || speakerLabel || null`: the one speaker-name rule. */
export function speakerDisplayName(speaker: SpeakerNames | null | undefined): string | null {
  if (!speaker) return null;
  return cleanName(speaker.userRenamedTo) ?? cleanName(speaker.inferredName) ?? cleanName(speaker.speakerLabel);
}

// ── normalisation ───────────────────────────────────────────────────────────

/**
 * NFKC, lowercase, every character that is not a letter, digit or combining
 * mark becomes a space, whitespace collapsed. Applied to both sides so
 * punctuation, curly quotes, case and spacing never decide a match.
 */
export function normalizeForMatch(text: string): string {
  if (typeof text !== 'string' || text === '') return '';
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim();
}

const LEADING_MARKER_RE = /^\s*\[\s*\d{1,2}(?::\d{2}){1,2}\s*\]\s*/;
// A label is `SPEAKER_01:` or a short run of capitalised words (`Daniel Okafor:`); a lowercase
// clause before a colon (`we agreed on one thing: ship it`) is sentence content, not a label.
const LEADING_LABEL_RE = /^\s*(?:SPEAKER[_ ]?\d+|\p{Lu}[\p{L}\p{N}'._-]*(?: \p{Lu}[\p{L}\p{N}'._-]*){0,3})\s*:\s+/u;

/** Remove a leading `[mm:ss]` / `[h:mm:ss]` marker and a leading `LABEL:` the model copied along. */
export function stripQuoteDecorations(quote: string): string {
  if (typeof quote !== 'string') return '';
  let out = quote.replace(LEADING_MARKER_RE, '');
  // Only a label at the very start; a colon later in the sentence is content.
  out = out.replace(LEADING_LABEL_RE, '');
  return out.trim();
}

// ── moments ─────────────────────────────────────────────────────────────────

/** A real offset into the recording: finite, >= 0 (0 is valid), within the duration (+1s) when it is known. */
export function isValidMoment(value: unknown, durationSeconds?: number | null): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return false;
  if (typeof durationSeconds === 'number' && Number.isFinite(durationSeconds) && durationSeconds > 0) {
    return value <= durationSeconds + DURATION_SLACK_SECONDS;
  }
  return true;
}

/** `mm:ss`, or `h:mm:ss` from one hour. Anything that is not a non-negative number is `00:00`. */
export function formatMoment(seconds: number): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

// ── matching ────────────────────────────────────────────────────────────────

/**
 * Normalise every segment's ORIGINAL text once and join them with single
 * spaces, so one `indexOf` finds a quote that runs across several adjacent
 * utterances. Build it once per analysis, resolve many quotes against it.
 */
export function buildSegmentIndex(segments: readonly IndexSegment[] | null | undefined): SegmentIndex {
  const list: readonly IndexSegment[] = Array.isArray(segments) ? segments : [];
  const parts: string[] = [];
  const entries: IndexEntry[] = [];
  let offset = 0;
  for (let i = 0; i < list.length; i++) {
    const normalized = normalizeForMatch(list[i]?.text as string);
    if (normalized === '') continue;
    if (parts.length > 0) offset += 1; // the joining space
    entries.push({ segment: i, start: offset, end: offset + normalized.length });
    parts.push(normalized);
    offset += normalized.length;
  }
  return { segments: list, joined: parts.join(' '), entries };
}

function asIndex(source: SegmentIndex | readonly IndexSegment[] | null | undefined): SegmentIndex {
  if (source && !Array.isArray(source) && typeof (source as SegmentIndex).joined === 'string') {
    return source as SegmentIndex;
  }
  return buildSegmentIndex(source as readonly IndexSegment[] | null | undefined);
}

/** Every boundary-valid occurrence of `needle` at or after `from` (whole words only), capped. */
function findOccurrences(joined: string, needle: string, from: number, limit: number): number[] {
  const found: number[] = [];
  let at = from;
  let scanned = 0;
  while (found.length < limit && scanned < limit * 10) {
    const i = joined.indexOf(needle, at);
    if (i === -1) break;
    scanned++;
    const end = i + needle.length;
    const startsWord = i === 0 || joined.charCodeAt(i - 1) === 32;
    const endsWord = end === joined.length || joined.charCodeAt(end) === 32;
    if (startsWord && endsWord) found.push(i);
    at = i + 1;
  }
  return found;
}

/** The first boundary-valid occurrence of `needle` at or after `from`, or -1. */
function findFirst(joined: string, needle: string, from: number): number {
  return findOccurrences(joined, needle, from, 1)[0] ?? -1;
}

/** Index into `entries` of the segment that holds `offset` (binary search). */
function entryAt(entries: readonly IndexEntry[], offset: number): number {
  let lo = 0;
  let hi = entries.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (entries[mid].start <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Offsets in `joined` where the whole quote (all ellipsis fragments, in order) starts. */
function matchOffsets(joined: string, fragments: string[]): number[] {
  if (joined === '' || fragments.length === 0) return [];
  const starts = findOccurrences(joined, fragments[0], 0, MAX_OCCURRENCES);
  if (fragments.length === 1) return starts;
  const matched: number[] = [];
  for (const start of starts) {
    let cursor = start + fragments[0].length;
    let ok = true;
    for (let f = 1; f < fragments.length; f++) {
      const at = findFirst(joined, fragments[f], cursor);
      if (at === -1 || at - cursor > ELLIPSIS_WINDOW) {
        ok = false;
        break;
      }
      cursor = at + fragments[f].length;
    }
    if (ok) matched.push(start);
  }
  return matched;
}

function quoteFragments(quote: string): string[] {
  return stripQuoteDecorations(quote)
    .split(/\.{3,}|…/u)
    .map(normalizeForMatch)
    .filter((f) => f !== '');
}

/**
 * Look a quote up in the transcript. Containment of the normalised quote in
 * the normalised ORIGINAL text, whole words, quotes may span segments and may
 * contain `...` gaps. With several occurrences the one whose segment starts
 * closest to the model's moment wins (first if the moment is unusable).
 *
 * `found` reports the segment where the quote begins and that segment's
 * start; `not_found` keeps the model's moment only when it is a valid one.
 */
export function resolveQuote(
  quote: unknown,
  modelMoment: unknown,
  segments: SegmentIndex | readonly IndexSegment[] | null | undefined,
  durationSeconds?: number | null,
): QuoteResolution {
  const moment = isValidMoment(modelMoment, durationSeconds) ? modelMoment : null;
  const notFound: QuoteResolution = { segmentId: null, timestamp: moment, match: 'not_found' };
  const text = asString(quote);
  if (text === null) return notFound;

  const index = asIndex(segments);
  const fragments = quoteFragments(text);
  const offsets = matchOffsets(index.joined, fragments);
  if (offsets.length === 0) return notFound;

  let best = index.entries[entryAt(index.entries, offsets[0])];
  if (moment !== null && offsets.length > 1) {
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const offset of offsets) {
      const entry = index.entries[entryAt(index.entries, offset)];
      const start = index.segments[entry.segment]?.startTime;
      const distance = typeof start === 'number' && Number.isFinite(start) ? Math.abs(start - moment) : Number.POSITIVE_INFINITY;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = entry;
      }
    }
  }
  const segment = index.segments[best.segment];
  const startTime = typeof segment?.startTime === 'number' && Number.isFinite(segment.startTime) ? segment.startTime : null;
  return { segmentId: segment?.id ?? null, timestamp: startTime, match: 'found' };
}

// ── intake ──────────────────────────────────────────────────────────────────

/**
 * The intake mapping: a model quote plus its moment becomes one stored
 * reference, or `null` when there is no usable quote (the task/insight is
 * still stored, just without a reference). Pure, so a retried delivery
 * computes the same result.
 */
export function toStoredRef(
  quote: unknown,
  modelMoment: unknown,
  segments: SegmentIndex | readonly IndexSegment[] | null | undefined,
  durationSeconds?: number | null,
): StoredQuoteRef | null {
  const text = asString(quote);
  if (text === null) return null;
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const capped = trimmed.length > MAX_QUOTE_LENGTH ? trimmed.slice(0, MAX_QUOTE_LENGTH) : trimmed;
  const resolved = resolveQuote(capped, modelMoment, segments, durationSeconds);
  return { v: 1, quote: capped, timestamp: resolved.timestamp, segmentId: resolved.segmentId, match: resolved.match };
}

// ── read side ───────────────────────────────────────────────────────────────

interface LooseRef {
  quote: string | null;
  timestamp: unknown;
  segmentId: string | null;
  match: unknown;
  v: unknown;
}

function looseRefs(refs: unknown): LooseRef[] {
  if (!Array.isArray(refs)) return [];
  const out: LooseRef[] = [];
  for (const raw of refs) {
    if (!isRecord(raw)) continue;
    const quote = typeof raw.quote === 'string' && raw.quote.trim() !== '' ? raw.quote.trim().slice(0, MAX_QUOTE_LENGTH) : null;
    out.push({
      quote,
      timestamp: raw.timestamp,
      segmentId: typeof raw.segmentId === 'string' && raw.segmentId !== '' ? raw.segmentId : null,
      match: raw.match,
      v: raw.v,
    });
  }
  return out;
}

function verifiedView(
  quote: string,
  segment: ViewSegment,
  fallbackMoment: number | null,
): SourceQuoteView {
  const edited = segment.editedText !== null && segment.editedText !== undefined;
  const start = typeof segment.startTime === 'number' && Number.isFinite(segment.startTime) && segment.startTime >= 0 ? segment.startTime : null;
  return {
    quote,
    state: edited ? 'edited' : 'verified',
    momentSeconds: start ?? fallbackMoment,
    segmentId: segment.id,
    speaker: speakerDisplayName(segment.speaker),
  };
}

/**
 * Turn the stored array (new v1 references, or legacy `{quote, timestamp}`
 * elements, or garbage) into the one view model the UI renders.
 * `null` means "render nothing", exactly as before this feature.
 */
export function buildQuoteView(
  refs: unknown,
  lookup: QuoteLookup,
  durationSeconds?: number | null,
  options: { unverifiedPolicy?: UnverifiedQuotePolicy } = {},
): SourceQuoteView | null {
  const list = looseRefs(refs);
  const policy = options.unverifiedPolicy ?? UNVERIFIED_QUOTE_POLICY;

  const primary = list.find((r) => r.quote !== null);
  if (!primary) {
    const moment = list.find((r) => isValidMoment(r.timestamp, durationSeconds));
    if (!moment) return null;
    return { quote: null, state: 'moment_only', momentSeconds: moment.timestamp as number, segmentId: null, speaker: null };
  }

  const quote = primary.quote as string;
  const storedMoment = isValidMoment(primary.timestamp, durationSeconds) ? (primary.timestamp as number) : null;
  const isV1 = primary.v === 1;

  let view: SourceQuoteView | null = null;

  if (isV1 && primary.match === 'not_found') {
    view = { quote, state: 'unverified', momentSeconds: storedMoment, segmentId: null, speaker: null };
  } else {
    // v1 found (segment loaded by id) or anything that needs the legacy resolver.
    const loaded = isV1 && primary.segmentId ? lookup.byId.get(primary.segmentId) : undefined;
    if (loaded) {
      view = verifiedView(quote, loaded, storedMoment);
    } else if (lookup.index) {
      const resolved = resolveQuote(quote, primary.timestamp, lookup.index, durationSeconds);
      const hit = resolved.match === 'found' && resolved.segmentId !== null ? findViewSegment(lookup, resolved.segmentId) : undefined;
      view = hit
        ? verifiedView(quote, hit, storedMoment)
        : { quote, state: 'unverified', momentSeconds: storedMoment, segmentId: null, speaker: null };
    } else {
      view = { quote, state: 'unverified', momentSeconds: storedMoment, segmentId: null, speaker: null };
    }
  }

  if (view.state === 'unverified' && policy === 'hide') {
    return view.momentSeconds === null
      ? null
      : { quote: null, state: 'moment_only', momentSeconds: view.momentSeconds, segmentId: null, speaker: null };
  }
  return view;
}

/**
 * Ids the read side must load to render these references: the segment of the
 * primary reference when it is a v1 `found` reference. Anything else needs no
 * segment row.
 */
export function referencedSegmentIds(refs: unknown): string[] {
  const primary = looseRefs(refs).find((r) => r.quote !== null);
  if (!primary || primary.v !== 1 || primary.match === 'not_found' || primary.segmentId === null) return [];
  return [primary.segmentId];
}

/**
 * True when rendering these references needs the full-text index: a legacy
 * quote (no `v`), or a v1 `found` reference whose segment was not loaded.
 */
export function refsNeedIndex(refs: unknown, loadedIds: { has(_id: string): boolean }): boolean {
  const primary = looseRefs(refs).find((r) => r.quote !== null);
  if (!primary) return false;
  if (primary.v !== 1) return true;
  if (primary.match === 'not_found') return false;
  return primary.segmentId === null || !loadedIds.has(primary.segmentId);
}

function findViewSegment(lookup: QuoteLookup, id: string): ViewSegment | undefined {
  const byId = lookup.byId.get(id);
  if (byId) return byId;
  const fromIndex = lookup.index?.segments.find((s) => s.id === id);
  if (!fromIndex || typeof fromIndex.id !== 'string') return undefined;
  return { id: fromIndex.id, startTime: fromIndex.startTime, editedText: fromIndex.editedText ?? null, speaker: fromIndex.speaker ?? null };
}

type LocalEdits = ReadonlySet<string> | ReadonlyMap<string, unknown> | readonly string[] | Readonly<Record<string, unknown>>;

function hasEdit(edits: LocalEdits | null | undefined, id: string): boolean {
  if (!edits) return false;
  if (edits instanceof Set || edits instanceof Map) return edits.has(id);
  if (Array.isArray(edits)) return edits.includes(id);
  return Object.prototype.hasOwnProperty.call(edits, id);
}

/**
 * Client overlay: a line the user edited in this browser session turns a
 * `verified` view into `edited` without waiting for a reload. Returns the same
 * object when nothing changes.
 */
export function markLineEdited(view: SourceQuoteView | null | undefined, localEdits: LocalEdits | null | undefined): SourceQuoteView | null {
  if (!view) return null;
  if (view.state !== 'verified' || view.segmentId === null) return view;
  return hasEdit(localEdits, view.segmentId) ? { ...view, state: 'edited' } : view;
}

/** What the task slide-over prints for one stored mention. Tolerates anything. */
export function mentionLabel(ref: unknown): MentionLabel {
  if (!isRecord(ref)) return { quote: null, momentLabel: null, unverified: false };
  const quote = typeof ref.quote === 'string' && ref.quote.trim() !== '' ? ref.quote.trim() : null;
  return {
    quote,
    momentLabel: isValidMoment(ref.timestamp) ? formatMoment(ref.timestamp) : null,
    unverified: ref.match === 'not_found',
  };
}
