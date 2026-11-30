'use client';

import { useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react';
import { QUOTE_LABELS, formatMoment, isValidMoment, type SourceQuoteView } from '@/lib/source-quote';

/**
 * Where a decision, action or risk came from: the words, who said them and a
 * one-click jump to that moment. The single renderer for the meeting page, the
 * shared page and the v4 panel (spec 002).
 *
 * The quote is meeting content and therefore untrusted: it is only ever a
 * React text node (escaped), never HTML, and never interpreted as markdown.
 */

export interface SourceQuoteProps {
  /** `null` renders nothing at all (no wrapper element): the item looks exactly as before. */
  view: SourceQuoteView | null;
  /** Seconds (never milliseconds) and the transcript line to highlight, when known. */
  onJump?: (_momentSeconds: number, _segmentId: string | null) => void;
  /** `v2` = CSS-variable design system, `plain` = Tailwind (shared page, v4 panel). */
  tone?: 'v2' | 'plain';
}

/** Longer than this gets a Show more control (static markup cannot measure overflow). */
const CLAMP_CHARS = 280;

const V2_QUOTE: CSSProperties = { color: 'var(--ink-2)', borderLeft: '2px solid var(--line)' };
const V2_QUOTE_UNVERIFIED: CSSProperties = {
  color: 'var(--ink-2)',
  borderLeft: '2px dashed var(--warn)',
  background: 'var(--warn-soft)',
  fontStyle: 'italic',
};

export function SourceQuote({ view, onJump, tone = 'v2' }: SourceQuoteProps) {
  const [expanded, setExpanded] = useState(false);
  if (!view) return null;

  const plain = tone === 'plain';
  const moment = isValidMoment(view.momentSeconds) ? view.momentSeconds : null;
  const quote = view.quote;
  const unverified = view.state === 'unverified';
  const long = quote !== null && quote.length > CLAMP_CHARS;
  const speaker = view.state === 'verified' || view.state === 'edited' ? view.speaker : null;
  const label =
    view.state === 'unverified' ? QUOTE_LABELS.unverified : view.state === 'edited' ? QUOTE_LABELS.edited : null;

  const stop = (e: MouseEvent | KeyboardEvent) => e.stopPropagation();

  const quoteClass = [
    'block pl-2.5 pr-2 py-1 text-[12.5px] leading-snug break-words',
    "before:content-['“'] after:content-['”'] [quotes:none]",
    plain
      ? unverified
        ? 'border-l-2 border-dashed border-amber-400 bg-amber-50 italic text-zinc-600 dark:bg-amber-400/10 dark:text-zinc-300'
        : 'border-l-2 border-zinc-200 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300'
      : '',
    long && !expanded ? 'line-clamp-3' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const metaClass = plain
    ? 'flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400'
    : 'flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]';
  const metaStyle: CSSProperties | undefined = plain ? undefined : { color: 'var(--ink-3)' };

  const buttonClass = plain
    ? 'inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[11px] text-indigo-600 hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 dark:text-indigo-300 dark:hover:bg-indigo-400/10'
    : 'inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[11px] hover:opacity-80 focus-visible:outline focus-visible:outline-2';
  const buttonStyle: CSSProperties | undefined = plain ? undefined : { color: 'var(--accent)' };

  return (
    <div className="mt-2 space-y-1" data-source-quote={view.state}>
      {quote !== null && (
        <q className={quoteClass} style={plain ? undefined : unverified ? V2_QUOTE_UNVERIFIED : V2_QUOTE}>
          {quote}
        </q>
      )}
      <div className={metaClass} style={metaStyle}>
        {speaker && <span className="font-medium">{speaker}</span>}
        {moment !== null && (
          <button
            type="button"
            aria-label={`Jump to ${formatMoment(moment)}`}
            className={buttonClass}
            style={buttonStyle}
            onClick={(e) => {
              stop(e);
              onJump?.(moment, view.segmentId);
            }}
            onKeyDown={stop}
          >
            {formatMoment(moment)}
          </button>
        )}
        {label && <span>{label}</span>}
        {long && (
          <button
            type="button"
            aria-expanded={expanded}
            className={plain ? 'underline hover:no-underline' : 'underline hover:opacity-80'}
            onClick={(e) => {
              stop(e);
              setExpanded((v) => !v);
            }}
            onKeyDown={stop}
          >
            {expanded ? 'Show less' : 'Show more'}
          </button>
        )}
      </div>
    </div>
  );
}
