/**
 * Transcript and minutes serializers (roadmap 31 · H1/H2).
 *
 * Every export path reads segment text through `effectiveText()` so a user
 * correction (TranscriptSegment.editedText, roadmap 31 · H4) wins over the raw
 * ASR text. The original `text` column is never rewritten.
 *
 * Speaker labelling follows what meeting tools emit today:
 *   SRT — `Name: utterance` (plain text; no markup is portable in SRT)
 *   VTT — `<v Name>utterance</v>` (the WebVTT voice span, as Zoom/Teams emit)
 */

import { QUOTE_LABELS, formatMoment, isValidMoment, type QuoteState } from './source-quote';

// ── segment types ────────────────────────────────────────────────────────────

export interface ExportableSegment {
  /** Seconds from recording start. */
  startTime: number;
  /** Seconds from recording start; null when the ASR gave no end time. */
  endTime?: number | null;
  text: string;
  editedText?: string | null;
  speakerName?: string | null;
}

/** User-corrected text wins over the ASR text; the original stays untouched. */
export function effectiveText(
  segment: Pick<ExportableSegment, 'text' | 'editedText'>
): string {
  return segment.editedText ?? segment.text;
}

// ── timecodes ────────────────────────────────────────────────────────────────

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

/**
 * `HH:MM:SS<sep>mmm` — SRT uses a comma separator, WebVTT a period. Hours are
 * not wrapped at 24 and grow past two digits for very long recordings.
 */
export function formatTimecode(seconds: number, separator: ',' | '.'): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalMs = Math.round(safe * 1000);
  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(secs, 2)}${separator}${pad(ms, 3)}`;
}

export const formatSrtTimecode = (seconds: number) => formatTimecode(seconds, ',');
export const formatVttTimecode = (seconds: number) => formatTimecode(seconds, '.');

/** Cues must advance: a missing or non-increasing end time gets a 2s window. */
const DEFAULT_CUE_SECONDS = 2;

function cueEnd(segment: ExportableSegment): number {
  const start = Math.max(0, segment.startTime);
  const end = segment.endTime;
  if (typeof end === 'number' && Number.isFinite(end) && end > start) return end;
  return start + DEFAULT_CUE_SECONDS;
}

/** Cue bodies are single-line: embedded newlines would split the cue. */
function oneLine(text: string): string {
  return text.replace(/\s*\r?\n\s*/g, ' ').trim();
}

function escapeVtt(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function cueSegments(segments: ExportableSegment[]): ExportableSegment[] {
  return segments
    .filter((segment) => oneLine(effectiveText(segment)).length > 0)
    .sort((a, b) => a.startTime - b.startTime);
}

// ── subtitle builders ────────────────────────────────────────────────────────

export function buildSrt(segments: ExportableSegment[]): string {
  const cues = cueSegments(segments).map((segment, index) => {
    const body = oneLine(effectiveText(segment));
    const speaker = segment.speakerName?.trim();
    return [
      String(index + 1),
      `${formatSrtTimecode(segment.startTime)} --> ${formatSrtTimecode(cueEnd(segment))}`,
      speaker ? `${speaker}: ${body}` : body,
    ].join('\n');
  });
  return cues.length > 0 ? `${cues.join('\n\n')}\n` : '';
}

export function buildVtt(segments: ExportableSegment[]): string {
  const cues = cueSegments(segments).map((segment, index) => {
    const body = escapeVtt(oneLine(effectiveText(segment)));
    const speaker = segment.speakerName?.trim();
    return [
      String(index + 1),
      `${formatVttTimecode(segment.startTime)} --> ${formatVttTimecode(cueEnd(segment))}`,
      speaker ? `<v ${escapeVtt(speaker)}>${body}</v>` : body,
    ].join('\n');
  });
  return `WEBVTT\n\n${cues.join('\n\n')}${cues.length > 0 ? '\n' : ''}`;
}

// ── meeting minutes ──────────────────────────────────────────────────────────

/**
 * Where an item came from (spec 002): the words, who said them, when, and how
 * far they can be trusted. All four are `null`/absent when nothing is known,
 * and then the item exports exactly as it did before this feature.
 */
export interface MinutesSourceFields {
  quote?: string | null;
  quoteSpeaker?: string | null;
  momentSeconds?: number | null;
  quoteState?: QuoteState | null;
}

export interface MinutesDecision extends MinutesSourceFields {
  content: string;
}

export interface MinutesActionItem extends MinutesSourceFields {
  title: string;
  owner?: string | null;
  priority?: string | null;
  dueDate?: string | null;
}

export interface MinutesInsight extends MinutesSourceFields {
  type: string;
  content: string;
}

/**
 * One key point of the meeting (spec 004). `importance` orders them (higher is
 * more important); `importanceLabel` is the word shown next to it when the
 * source gave one. Markdown, CSV and JSON exports ignore key points, so those
 * formats are unchanged.
 */
export interface MinutesKeyPoint {
  text: string;
  importance: number | null;
  importanceLabel: string | null;
  context: string | null;
}

export interface MinutesData {
  title: string;
  /** ISO string — the recording start, when known. */
  date: string | null;
  durationSeconds: number | null;
  participants: string[];
  /** Executive summary as stored: markdown. */
  summary: string | null;
  /** Used by the PDF and Word minutes only; see `resolveKeyPoints`. */
  keyPoints: MinutesKeyPoint[];
  decisions: MinutesDecision[];
  actionItems: MinutesActionItem[];
  /** Non-decision insights (risks, blockers, opportunities…). */
  insights: MinutesInsight[];
}

// ── citations ────────────────────────────────────────────────────────────────

function citedMoment(item: MinutesSourceFields): string | null {
  return isValidMoment(item.momentSeconds) ? formatMoment(item.momentSeconds as number) : null;
}

/**
 * The one citation string Markdown and PDF share (contracts/exports.md):
 *   verified    "quote" (Speaker, 04:12)
 *   edited      "quote" (Speaker, 04:12) - <edited label>
 *   unverified  "quote" (04:12) - <paraphrase label>      (never a speaker)
 *   moment_only (at 04:12)
 * `null` when there is nothing to cite, so the item renders as before. Raw
 * text: each output format escapes it for itself.
 */
export function formatCitation(item: MinutesSourceFields): string | null {
  const state = item.quoteState;
  if (!state) return null;
  const moment = citedMoment(item);
  const quote = typeof item.quote === 'string' && item.quote.trim() !== '' ? item.quote.trim() : null;

  if (state === 'moment_only') return moment ? `(at ${moment})` : null;
  if (quote === null) return null;

  const speaker =
    state !== 'unverified' && typeof item.quoteSpeaker === 'string' && item.quoteSpeaker.trim() !== ''
      ? item.quoteSpeaker.trim()
      : null;
  const parts = [speaker, moment].filter((part): part is string => part !== null);
  const base = `"${quote}"${parts.length > 0 ? ` (${parts.join(', ')})` : ''}`;

  if (state === 'edited') return `${base} - ${QUOTE_LABELS.edited}`;
  if (state === 'unverified') return `${base} - ${QUOTE_LABELS.unverified}`;
  return base;
}

/**
 * Meeting speech is untrusted input to a Markdown document: escape everything
 * that could make a heading, link, emphasis, HTML tag, list or table break, and
 * collapse newlines so it stays on one line.
 */
export function escapeMarkdownText(text: string): string {
  const flat = text.replace(/\s*\r?\n\s*|\r/g, ' ').trim();
  const escaped = flat.replace(/[\\`*_[\]<>|#]/g, '\\$&');
  return escaped
    .replace(/^([-+>])/, '\\$1')
    .replace(/^(\d+)([.)])(?=\s)/, '$1\\$2');
}

/** Cut to `max` characters on a word boundary, ending in an ellipsis. */
function truncateAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  const trimmed = (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd();
  return `${trimmed}…`;
}

const SOURCE_CELL_MAX = 160;

export function formatMinutesDate(iso: string | null): string {
  if (!iso) return 'Date unknown';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Date unknown';
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatMinutesDuration(seconds: number | null): string | null {
  if (!seconds || seconds <= 0) return null;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

export function buildMarkdownMinutes(minutes: MinutesData): string {
  const lines: string[] = [`# ${minutes.title}`, ''];

  const meta = [formatMinutesDate(minutes.date)];
  const duration = formatMinutesDuration(minutes.durationSeconds);
  if (duration) meta.push(duration);
  lines.push(`_${meta.join(' · ')}_`, '');

  if (minutes.participants.length > 0) {
    lines.push('**Participants:** ' + minutes.participants.join(', '), '');
  }

  if (minutes.summary) {
    lines.push('## Summary', '', minutes.summary.trim(), '');
  }

  if (minutes.decisions.length > 0) {
    lines.push('## Decisions', '');
    for (const decision of minutes.decisions) {
      lines.push(`- ${decision.content}`);
      pushCitationLine(lines, decision);
    }
    lines.push('');
  }

  if (minutes.actionItems.length > 0) {
    lines.push('## Action items', '');
    lines.push('| Action | Owner | Priority | Due | Source |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const item of minutes.actionItems) {
      const citation = formatCitation(item);
      lines.push(
        `| ${escapeTableCell(item.title)} | ${escapeTableCell(item.owner)} | ` +
          `${escapeTableCell(item.priority)} | ${escapeTableCell(item.dueDate)} | ` +
          `${citation ? escapeMarkdownText(truncateAtWord(citation, SOURCE_CELL_MAX)) : '—'} |`
      );
    }
    lines.push('');
  }

  if (minutes.insights.length > 0) {
    lines.push('## Insights', '');
    for (const insight of minutes.insights) {
      lines.push(`- **${insight.type}** — ${insight.content}`);
      pushCitationLine(lines, insight);
    }
    lines.push('');
  }

  return lines.join('\n');
}

function pushCitationLine(lines: string[], item: MinutesSourceFields): void {
  const citation = formatCitation(item);
  if (citation) lines.push(`  > ${escapeMarkdownText(citation)}`);
}

function escapeTableCell(value: string | null | undefined): string {
  if (!value) return '—';
  return oneLine(value).replace(/\|/g, '\\|');
}

// ── CSV ──────────────────────────────────────────────────────────────────────

/** A leading character a spreadsheet would read as the start of a formula. */
const CSV_FORMULA_START = /^[=+\-@\t\r]/;

function csvCell(value: string | null | undefined): string {
  let text = value ?? '';
  // Meeting speech and AI output end up in these cells; a quote that starts
  // with `=` must open as text in Excel/Sheets, not run as a formula.
  if (CSV_FORMULA_START.test(text)) text = `'${text}`;
  text = text.replace(/\r?\n/g, ' ');
  return `"${text.replace(/"/g, '""')}"`;
}

/** A number we generated ourselves (a moment in seconds): quoted, never prefixed. */
function csvNumber(value: number | null | undefined): string {
  return `"${isValidMoment(value) ? String(value) : ''}"`;
}

function csvSourceCells(item: MinutesSourceFields): string[] {
  return [
    csvCell(item.quote),
    csvCell(item.quoteSpeaker),
    csvNumber(item.momentSeconds),
    csvCell(item.quoteState),
  ];
}

/**
 * One row per action item, decision and insight — the flat view a spreadsheet
 * can filter, matching what the export card promises. The first five columns are
 * unchanged; Quote, Speaker, Moment (s) and Quote state follow (spec 002).
 */
export function buildMinutesCsv(minutes: MinutesData): string {
  const rows: string[] = ['Type,Content,Owner,Priority,Due,Quote,Speaker,Moment (s),Quote state'];
  for (const item of minutes.actionItems) {
    rows.push(
      [
        csvCell('action'),
        csvCell(item.title),
        csvCell(item.owner),
        csvCell(item.priority),
        csvCell(item.dueDate),
        ...csvSourceCells(item),
      ].join(',')
    );
  }
  for (const decision of minutes.decisions) {
    rows.push(
      [
        csvCell('decision'),
        csvCell(decision.content),
        csvCell(''),
        csvCell(''),
        csvCell(''),
        ...csvSourceCells(decision),
      ].join(',')
    );
  }
  for (const insight of minutes.insights) {
    rows.push(
      [
        csvCell(insight.type),
        csvCell(insight.content),
        csvCell(''),
        csvCell(''),
        csvCell(''),
        ...csvSourceCells(insight),
      ].join(',')
    );
  }
  return `${rows.join('\n')}\n`;
}

// ── JSON ─────────────────────────────────────────────────────────────────────

interface JsonSourceFields {
  quote: string | null;
  quoteSpeaker: string | null;
  momentSeconds: number | null;
  quoteState: QuoteState | null;
}

function jsonSource(item: MinutesSourceFields): JsonSourceFields {
  return {
    quote: typeof item.quote === 'string' && item.quote !== '' ? item.quote : null,
    quoteSpeaker: typeof item.quoteSpeaker === 'string' && item.quoteSpeaker !== '' ? item.quoteSpeaker : null,
    momentSeconds: isValidMoment(item.momentSeconds) ? (item.momentSeconds as number) : null,
    quoteState: item.quoteState ?? null,
  };
}

/**
 * The `minutes` object of the JSON export: the four source fields are present
 * on EVERY decision, action item and insight (`null` when unknown), with the
 * full, untruncated quote.
 */
export function buildMinutesJson(minutes: MinutesData) {
  return {
    title: minutes.title,
    date: minutes.date,
    durationSeconds: minutes.durationSeconds,
    participants: minutes.participants,
    summary: minutes.summary,
    decisions: minutes.decisions.map((decision) => ({ content: decision.content, ...jsonSource(decision) })),
    actionItems: minutes.actionItems.map((item) => ({
      title: item.title,
      owner: item.owner ?? null,
      priority: item.priority ?? null,
      dueDate: item.dueDate ?? null,
      ...jsonSource(item),
    })),
    insights: minutes.insights.map((insight) => ({
      type: insight.type,
      content: insight.content,
      ...jsonSource(insight),
    })),
  };
}

// ── filenames ────────────────────────────────────────────────────────────────

export function exportFilename(title: string | null, extension: string): string {
  const slug = (title || 'recording')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'recording'}.${extension}`;
}

// ── readable transcript (txt / markdown / docx) ──────────────────────────────

/** One printed transcript line: `[mm:ss]` (`[h:mm:ss]` past an hour), speaker, text. */
export interface TranscriptLineView {
  stamp: string;
  speaker: string;
  text: string;
}

function stampFor(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return h > 0 ? `${h}:${pad(m, 2)}:${pad(s, 2)}` : `${pad(m, 2)}:${pad(s, 2)}`;
}

/** Non-empty segments in time order, with corrections applied. */
export function transcriptLines(segments: ExportableSegment[]): TranscriptLineView[] {
  return cueSegments(segments).map((segment) => ({
    stamp: stampFor(segment.startTime),
    speaker: segment.speakerName?.trim() || 'Unknown speaker',
    text: oneLine(effectiveText(segment)),
  }));
}

export function buildTranscriptText(title: string, segments: ExportableSegment[]): string {
  const lines = transcriptLines(segments).map((l) => `[${l.stamp}] ${l.speaker}: ${l.text}`);
  return [`${title} — transcript`, '', ...lines, ''].join('\n');
}

export function buildTranscriptMarkdown(title: string, segments: ExportableSegment[]): string {
  const lines = transcriptLines(segments).map(
    (l) => `- \`${l.stamp}\` **${escapeMarkdownText(l.speaker)}:** ${escapeMarkdownText(l.text)}`,
  );
  return [`# ${escapeMarkdownText(title)} — transcript`, '', ...lines, ''].join('\n');
}
