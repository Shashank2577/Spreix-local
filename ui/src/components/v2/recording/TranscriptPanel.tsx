'use client';

import { RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, Maximize2, Minimize2, Pencil, Scissors, Search, X } from 'lucide-react';
import { ScrollArea } from '@/components/ui/v2/scroll-area';
import type { VisualFrame } from './Filmstrip';
import { chapterDividers, clock, type Chapter } from './recap-helpers';

// ── types ────────────────────────────────────────────────────────────────────

export interface TranscriptLine {
  id: string;
  speakerName: string;
  /** Effective text — the user's correction when one exists (roadmap 31 · H4). */
  text: string;
  startTime: number;
  endTime?: number | null;
  isFinal: boolean;
  /** True once the line has been corrected; drives the "edited" badge. */
  isEdited?: boolean;
}

interface TranscriptPanelProps {
  transcript: TranscriptLine[];
  activeSegmentId?: string | null;
  /**
   * The line a citation or `?seg=` link points at. It is marked
   * `data-cited="true"`, highlighted, and scrolled into view once. Independent
   * of playback state, which keeps driving `activeSegmentId`.
   */
  citedSegmentId?: string | null;
  /** Changes on every citation click so clicking the same source again scrolls back to it. */
  citeNonce?: number;
  isAutoScrollEnabled?: boolean;
  isLive?: boolean;
  transcriptRef?: RefObject<HTMLDivElement | null>;
  activeSegmentRef?: RefObject<HTMLDivElement | null>;
  onToggleAutoScroll?: () => void;
  onTimestampClick?: (timestamp: number) => void;
  /** Shows the full transcript inline (no "show full" link needed) */
  fullView?: boolean;
  /**
   * Visual-pipeline frames — rendered as [VISUAL] chips interleaved between
   * utterances at their timeline position (marked-transcript rendering).
   */
  visuals?: VisualFrame[];
  activeVisualId?: string | null;
  onVisualClick?: (tMs: number, visualId: string) => void;
  /**
   * Saves a corrected line (roadmap 31 · H4). Provided only where the viewer
   * owns the recording — the share page passes nothing and stays read-only.
   */
  onSegmentSave?: (segmentId: string, text: string) => Promise<void>;
  /** Opens the clip composer prefilled with this line's time range (H3). */
  onClipSegment?: (line: TranscriptLine) => void;
  /**
   * Layout variant — 'rail' is the compact sticky-sidebar rendering (default).
   * 'expanded' is the full-width reading surface: bigger type, two-line rows
   * (speaker+time / text), and a sticky mini-header with a search-within-
   * transcript box. The same component/state powers both placements — only
   * one is ever mounted at a time (see the recording detail page).
   */
  layout?: 'rail' | 'expanded';
  /** Whether this instance is the currently-expanded placement. */
  isExpanded?: boolean;
  /** Chapters (contract C5): a divider is drawn above the first line of each. */
  chapters?: Chapter[];
  /** Toggles between the rail and expanded placement — the parent decides where each is mounted. */
  onToggleExpand?: () => void;
}

// ── helpers ──────────────────────────────────────────────────────────────────

function formatTs(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ── skeleton ────────────────────────────────────────────────────────────────

export function TranscriptPanelSkeleton() {
  return (
    <div className="space-y-3 p-3">
      {[...Array(6)].map((_, i) => (
        <div key={i} className="flex gap-2">
          <div className="h-4 w-10 rounded animate-pulse" style={{ background: 'var(--surface-2)' }} />
          <div className="flex-1 space-y-1.5">
            <div className="h-3 w-20 rounded animate-pulse" style={{ background: 'var(--surface-2)' }} />
            <div
              className="h-3 rounded animate-pulse"
              style={{ background: 'var(--surface-2)', width: `${60 + (i * 7) % 30}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

// ── component ────────────────────────────────────────────────────────────────

/**
 * TranscriptPanel — scrollable speaker-labelled transcript.
 *
 * Click on a timestamp to seek the video (onTimestampClick).
 * Highlights the currently playing segment when activeSegmentId is set.
 * Real-time highlight sync requires the parent to call onVideoTimeUpdate and
 * pass the resulting activeSegmentId down — this is wired in the page.
 */
export function TranscriptPanel({
  transcript,
  activeSegmentId,
  citedSegmentId,
  citeNonce = 0,
  isAutoScrollEnabled,
  isLive,
  transcriptRef,
  activeSegmentRef,
  onToggleAutoScroll,
  onTimestampClick,
  fullView = false,
  visuals,
  activeVisualId,
  onVisualClick,
  onSegmentSave,
  onClipSegment,
  layout = 'rail',
  isExpanded = false,
  onToggleExpand,
  chapters,
}: TranscriptPanelProps) {
  const handleTs = useCallback(
    (ts: number) => {
      if (onTimestampClick) onTimestampClick(ts);
    },
    [onTimestampClick]
  );

  // Bring the cited line into view once per citation click (or `?seg=` link).
  // Runs again when the lines arrive, so a deep link that loads before the
  // transcript still lands on its line.
  const scrolledForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!citedSegmentId || !/^[\w-]+$/.test(citedSegmentId)) return;
    const key = `${citedSegmentId}:${citeNonce}`;
    if (scrolledForRef.current === key) return;
    const el = document.querySelector(`[data-segment-id="${citedSegmentId}"]`);
    if (!el) return;
    scrolledForRef.current = key;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [citedSegmentId, citeNonce, transcript.length]);

  // Inline editing state — one line at a time.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Search-within-transcript — expanded layout only, client-side filter over
  // already-loaded segments (the rail has no search box).
  const [expandedSearch, setExpandedSearch] = useState('');

  const startEdit = useCallback((line: TranscriptLine) => {
    setEditingId(line.id);
    setDraft(line.text);
    setSaveError(null);
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingId(null);
    setDraft('');
    setSaveError(null);
  }, []);

  const saveEdit = useCallback(
    async (line: TranscriptLine) => {
      const next = draft.trim();
      if (!onSegmentSave || !next || next === line.text) {
        cancelEdit();
        return;
      }
      setSaving(true);
      setSaveError(null);
      try {
        await onSegmentSave(line.id, next);
        cancelEdit();
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Could not save');
      } finally {
        setSaving(false);
      }
    },
    [draft, onSegmentSave, cancelEdit]
  );

  const filteredTranscript = useMemo(() => {
    if (layout !== 'expanded' || !expandedSearch.trim()) return transcript;
    const q = expandedSearch.trim().toLowerCase();
    return transcript.filter(
      (l) => l.text.toLowerCase().includes(q) || l.speakerName.toLowerCase().includes(q)
    );
  }, [transcript, layout, expandedSearch]);

  // Chapter dividers are placed against the whole transcript, so searching the
  // transcript never moves a chapter onto a different line.
  const dividers = useMemo(() => chapterDividers(chapters ?? [], transcript), [chapters, transcript]);

  // Frames interleaved at their timeline position: for each line we emit any
  // visuals whose tMs falls before that line's start time but after the
  // previous line's. O(lines + frames) — both lists are already sorted.
  // Performance optimization: Memoized to avoid O(N+M) recalculation on
  // frequent playback state updates (e.g., activeSegmentId changes).
  const rows = useMemo(() => {
    const result: Array<
      | { kind: 'line'; line: TranscriptLine }
      | { kind: 'visual'; visual: VisualFrame }
      | { kind: 'chapter'; chapter: Chapter }
    > = [];
    const pushLine = (line: TranscriptLine) => {
      const chapter = dividers.get(line.id);
      if (chapter) result.push({ kind: 'chapter', chapter });
      result.push({ kind: 'line', line });
    };
    if (visuals && visuals.length > 0) {
      let vi = 0;
      for (const line of filteredTranscript) {
        // Emit every frame that starts at or before this line's timestamp
        // (`<=` also flushes tMs=0 frames ahead of a 0-timestamped first line).
        while (vi < visuals.length && visuals[vi].tMs / 1000 <= line.startTime) {
          result.push({ kind: 'visual', visual: visuals[vi] });
          vi += 1;
        }
        pushLine(line);
      }
      while (vi < visuals.length) {
        result.push({ kind: 'visual', visual: visuals[vi] });
        vi += 1;
      }
    } else {
      for (const line of filteredTranscript) pushLine(line);
    }
    return result;
  }, [filteredTranscript, visuals, dividers]);

  if (!transcript || transcript.length === 0) {
    return (
      <div
        className="flex items-center justify-center h-full rounded-[var(--r-lg)] text-sm"
        style={{
          background: 'var(--surface-1)',
          border: '1px solid var(--line)',
          color: 'var(--ink-3)',
          fontFamily: 'var(--font-v2-sans)',
          minHeight: 200,
        }}
      >
        No transcript available
      </div>
    );
  }

  return (
    <div
      className="flex flex-col h-full rounded-[var(--r-lg)] overflow-hidden"
      style={{
        background: 'var(--surface-1)',
        border: '1px solid var(--line)',
      }}
    >
      {/* Header */}
      {layout === 'expanded' ? (
        <div
          className="sticky top-0 z-10 flex items-center gap-2 px-4 py-3 border-b shrink-0"
          style={{ borderColor: 'var(--line)', background: 'var(--surface-1)', fontFamily: 'var(--font-v2-sans)' }}
        >
          <span
            className="shrink-0 text-[11px] font-medium uppercase tracking-wide"
            style={{ color: 'var(--ink-3)' }}
          >
            Transcript{isLive ? ' · Live' : ''} · {transcript.length}
          </span>
          <div className="relative min-w-0 flex-1 max-w-xs">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--ink-3)' }}
            />
            <input
              value={expandedSearch}
              onChange={(e) => setExpandedSearch(e.target.value)}
              placeholder="Search this transcript…"
              className="w-full rounded-[var(--r-sm)] py-1.5 pl-8 pr-2.5 text-[12px] outline-none"
              style={{ background: 'var(--surface-2)', border: '1px solid var(--line)', color: 'var(--ink-1)' }}
              aria-label="Search within transcript"
            />
          </div>
          {isLive && onToggleAutoScroll && (
            <button
              onClick={onToggleAutoScroll}
              className="shrink-0 text-[11px] transition-colors"
              style={{ color: isAutoScrollEnabled ? 'var(--accent)' : 'var(--ink-3)' }}
            >
              {isAutoScrollEnabled ? 'Auto-scroll on' : 'Auto-scroll off'}
            </button>
          )}
          {onToggleExpand && (
            <button
              onClick={onToggleExpand}
              className="shrink-0 rounded p-1 transition-colors hover:opacity-75"
              style={{ color: 'var(--ink-3)' }}
              aria-label="Collapse transcript"
              title="Collapse transcript"
            >
              <Minimize2 size={14} />
            </button>
          )}
        </div>
      ) : (
        <div
          className="flex items-center justify-between px-3 py-2.5 border-b shrink-0"
          style={{ borderColor: 'var(--line)', fontFamily: 'var(--font-v2-sans)' }}
        >
          <span className="text-[11px] font-medium uppercase tracking-wide" style={{ color: 'var(--ink-3)' }}>
            Transcript{isLive ? ' · Live' : ' · Key moments'}
          </span>
          <div className="flex items-center gap-2">
            {isLive && onToggleAutoScroll && (
              <button
                onClick={onToggleAutoScroll}
                className="text-[11px] transition-colors"
                style={{ color: isAutoScrollEnabled ? 'var(--accent)' : 'var(--ink-3)' }}
              >
                {isAutoScrollEnabled ? 'Auto-scroll on' : 'Auto-scroll off'}
              </button>
            )}
            {onToggleExpand && !isExpanded && (
              <button
                onClick={onToggleExpand}
                className="rounded p-1 transition-colors hover:opacity-75"
                style={{ color: 'var(--ink-3)' }}
                aria-label="Expand transcript"
                title="Expand transcript"
              >
                <Maximize2 size={13} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Lines */}
      <div
        ref={transcriptRef}
        className="flex-1 overflow-y-auto"
        style={{ scrollbarWidth: 'thin', scrollbarColor: 'var(--line) transparent' }}
      >
        {layout === 'expanded' && filteredTranscript.length === 0 && transcript.length > 0 ? (
          <div className="flex flex-col items-center justify-center gap-1 py-16 text-center">
            <span className="text-[13px]" style={{ color: 'var(--ink-3)' }}>
              No lines match “{expandedSearch}”
            </span>
          </div>
        ) : (
          rows.map((row) => {
            if (row.kind === 'chapter') {
              const c = row.chapter;
              return (
                <button
                  key={`chapter-${c.id}`}
                  type="button"
                  onClick={() => handleTs(c.startTime)}
                  aria-label={`Chapter: ${c.title}, ${clock(c.startTime)}. Play from here`}
                  data-chapter-divider={c.id}
                  className="flex w-full items-baseline gap-3 px-3 py-2 text-left hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2"
                  style={{ background: 'var(--surface-2)', borderBottom: '1px solid var(--line)', outlineColor: 'var(--accent)' }}
                >
                  <span className="shrink-0 font-mono text-[13px] leading-[18px]" style={{ color: 'var(--accent)' }}>
                    {clock(c.startTime)}
                  </span>
                  <span className="min-w-0 text-[13px] leading-[18px] font-medium" style={{ color: 'var(--ink-1)' }}>
                    {c.title}
                  </span>
                </button>
              );
            }
            if (row.kind === 'visual') {
              const v = row.visual;
              const isActive = v.id === activeVisualId;
              return (
                <button
                  key={v.id}
                  onClick={() => onVisualClick?.(v.tMs, v.id)}
                  className="w-full flex items-center gap-3 px-3 py-2 border-b text-left transition-colors hover:opacity-90"
                  style={{
                    borderColor: 'var(--line-2)',
                    background: isActive ? 'var(--accent-soft)' : 'var(--surface-2)',
                  }}
                  aria-label={`Screen at ${formatTs(v.tMs / 1000)}${v.caption ? `: ${v.caption}` : ''}`}
                >
                  {/* Thumbnail */}
                  <span
                    className="shrink-0 rounded-[var(--r-sm)] overflow-hidden flex items-center justify-center"
                    style={{ width: 64, height: 36, background: 'var(--surface-1)', border: '1px solid var(--line)' }}
                  >
                    {v.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={v.url}
                        alt={v.caption ?? `Screen at ${formatTs(v.tMs / 1000)}`}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <span className="text-[10px]" style={{ color: 'var(--ink-3)', fontFamily: 'var(--font-v2-mono)' }}>
                        {formatTs(v.tMs / 1000)}
                      </span>
                    )}
                  </span>
                  {/* Label */}
                  <span className="flex-1 min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span
                        className="text-[10px] font-medium px-1.5 py-0.5 rounded"
                        style={{ background: 'var(--accent-soft)', color: 'var(--accent)', fontFamily: 'var(--font-v2-sans)' }}
                      >
                        VISUAL
                      </span>
                      <span
                        className="text-[10px]"
                        style={{ color: 'var(--ink-3)', fontFamily: 'var(--font-v2-mono)' }}
                      >
                        {formatTs(v.tMs / 1000)}
                      </span>
                    </span>
                    {v.caption && (
                      <span
                        className="block text-[12px] truncate mt-0.5"
                        style={{ color: 'var(--ink-2)', fontFamily: 'var(--font-v2-sans)' }}
                      >
                        {v.caption}
                      </span>
                    )}
                  </span>
                </button>
              );
            }

            const line = row.line;
            const isActive = line.id === activeSegmentId;
            const isCited = !!citedSegmentId && line.id === citedSegmentId;
            const isEditing = line.id === editingId;
            const citedStyle = isCited ? { boxShadow: 'inset 3px 0 0 var(--accent)', background: 'var(--accent-soft)' } : null;

            const actionButtons =
              !isEditing && (onSegmentSave || onClipSegment) ? (
                <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                  {onSegmentSave && (
                    <button
                      onClick={() => startEdit(line)}
                      className="rounded p-1 transition-colors hover:opacity-75"
                      style={{ color: 'var(--ink-3)' }}
                      aria-label="Edit this line"
                      title="Edit this line"
                    >
                      <Pencil size={12} />
                    </button>
                  )}
                  {onClipSegment && (
                    <button
                      onClick={() => onClipSegment(line)}
                      className="rounded p-1 transition-colors hover:opacity-75"
                      style={{ color: 'var(--ink-3)' }}
                      aria-label="Create a clip from this line"
                      title="Clip this moment"
                    >
                      <Scissors size={12} />
                    </button>
                  )}
                </div>
              ) : null;

            const editor = isEditing ? (
              <div className="mt-1 flex flex-col gap-1.5">
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') cancelEdit();
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) saveEdit(line);
                  }}
                  rows={Math.min(6, Math.ceil(draft.length / 60) + 1)}
                  autoFocus
                  className="w-full rounded-[var(--r-sm)] px-2 py-1.5 text-[13px] leading-[1.5] outline-none"
                  style={{
                    background: 'var(--surface-1)',
                    border: '1px solid var(--accent)',
                    color: 'var(--ink-1)',
                    fontFamily: 'var(--font-v2-sans)',
                  }}
                  aria-label="Corrected transcript text"
                />
                {saveError && (
                  <span className="text-[11px]" style={{ color: 'var(--danger)' }}>
                    {saveError}
                  </span>
                )}
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => saveEdit(line)}
                    disabled={saving || !draft.trim()}
                    className="inline-flex items-center gap-1 rounded-[var(--r-sm)] px-2 py-1 text-[11px] font-medium transition-opacity hover:opacity-85 disabled:opacity-50"
                    style={{ background: 'var(--accent)', color: 'var(--surface-0)' }}
                  >
                    {saving ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} />}
                    {saving ? 'Saving…' : 'Save'}
                  </button>
                  <button
                    onClick={cancelEdit}
                    disabled={saving}
                    className="inline-flex items-center gap-1 rounded-[var(--r-sm)] px-2 py-1 text-[11px] transition-opacity hover:opacity-75"
                    style={{ color: 'var(--ink-3)' }}
                  >
                    <X size={11} />
                    Cancel
                  </button>
                </div>
              </div>
            ) : null;

            if (layout === 'expanded') {
              return (
                <div
                  key={line.id}
                  ref={isActive ? activeSegmentRef : undefined}
                  data-segment-id={line.id}
                  aria-current={isActive ? 'true' : undefined}
                  data-cited={isCited ? 'true' : undefined}
                  className="group px-4 py-3 border-b transition-colors [content-visibility:auto] [contain-intrinsic-size:auto_72px]"
                  style={{
                    borderColor: 'var(--line-2)',
                    background: isActive ? 'var(--accent-soft)' : 'transparent',
                    ...citedStyle,
                  }}
                >
                  <div className="mb-1 flex items-center gap-2">
                    <button
                      onClick={() => handleTs(line.startTime)}
                      className="shrink-0 transition-colors hover:opacity-75"
                      style={{
                        fontFamily: 'var(--font-v2-mono)',
                        fontSize: 12,
                        color: 'var(--ink-3)',
                        cursor: line.startTime > 0 ? 'pointer' : 'default',
                        borderBottom: line.startTime > 0 ? '1px dashed var(--line)' : 'none',
                      }}
                    >
                      {line.startTime > 0 ? formatTs(line.startTime) : '—'}
                    </button>
                    {line.speakerName && (
                      <span
                        className="text-[12px] font-medium truncate"
                        style={{
                          color: isActive ? 'var(--accent)' : 'var(--ink-2)',
                          fontFamily: 'var(--font-v2-sans)',
                        }}
                      >
                        {line.speakerName}
                      </span>
                    )}
                    {line.isEdited && (
                      <span
                        className="shrink-0 rounded px-1 py-px text-[9px] font-medium uppercase tracking-wide"
                        style={{ background: 'var(--surface-2)', color: 'var(--ink-3)' }}
                        title="This line was corrected"
                      >
                        edited
                      </span>
                    )}
                    {actionButtons && <div className="ml-auto">{actionButtons}</div>}
                  </div>
                  {isEditing ? (
                    editor
                  ) : (
                    <p
                      className="text-[14px] leading-[1.6]"
                      style={{
                        color: isActive ? 'var(--ink-1)' : 'var(--ink-2)',
                        fontFamily: 'var(--font-v2-sans)',
                      }}
                    >
                      {line.text}
                    </p>
                  )}
                </div>
              );
            }

            return (
              <div
                key={line.id}
                ref={isActive ? activeSegmentRef : undefined}
                data-segment-id={line.id}
                aria-current={isActive ? 'true' : undefined}
                data-cited={isCited ? 'true' : undefined}
                className="group flex gap-2.5 px-3 py-2.5 border-b transition-colors [content-visibility:auto] [contain-intrinsic-size:auto_72px]"
                style={{
                  borderColor: 'var(--line-2)',
                  background: isActive ? 'var(--accent-soft)' : 'transparent',
                  ...citedStyle,
                }}
              >
                {/* Timestamp */}
                <button
                  onClick={() => handleTs(line.startTime)}
                  className="shrink-0 transition-colors hover:opacity-75"
                  style={{
                    fontFamily: 'var(--font-v2-mono)',
                    fontSize: 11,
                    color: 'var(--ink-3)',
                    paddingTop: 2,
                    minWidth: 36,
                    textAlign: 'right',
                    cursor: line.startTime > 0 ? 'pointer' : 'default',
                    borderBottom: line.startTime > 0 ? '1px dashed var(--line)' : 'none',
                  }}
                >
                  {line.startTime > 0 ? formatTs(line.startTime) : '—'}
                </button>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {line.speakerName && (
                        <span
                          className="text-[11px] font-medium truncate"
                          style={{
                            color: isActive ? 'var(--accent)' : 'var(--ink-2)',
                            fontFamily: 'var(--font-v2-sans)',
                          }}
                        >
                          {line.speakerName}
                        </span>
                      )}
                      {line.isEdited && (
                        <span
                          className="shrink-0 rounded px-1 py-px text-[9px] font-medium uppercase tracking-wide"
                          style={{ background: 'var(--surface-2)', color: 'var(--ink-3)' }}
                          title="This line was corrected"
                        >
                          edited
                        </span>
                      )}
                    </div>
                    {actionButtons}
                  </div>

                  {isEditing ? (
                    editor
                  ) : (
                    <p
                      className="text-[13px] leading-[1.5]"
                      style={{
                        color: isActive ? 'var(--ink-1)' : 'var(--ink-2)',
                        fontFamily: 'var(--font-v2-sans)',
                      }}
                    >
                      {line.text}
                    </p>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
