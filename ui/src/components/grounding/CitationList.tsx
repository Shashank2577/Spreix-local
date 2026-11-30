'use client';

/**
 * The sources of a grounded answer (spec 003, FR-003, FR-004, FR-010, FR-011).
 * Each row shows where the words are from (meeting title and date, or document
 * and page), who said them and when, and the words themselves. A row opens the
 * source: in place when the parent handles the click (the recording page seeks
 * its own player), otherwise by link.
 */

import type { ReactNode } from 'react';
import type { GroundedCitation } from '@/lib/grounding/types';
import { visibleSources } from '@/lib/grounding/status';
import { citationHeading, formatMeetingDate, formatMoment } from './format';

export interface CitationActionProps {
  citation: GroundedCitation;
  onCitationClick?: (citation: GroundedCitation) => void;
  /** Accessible name; rows leave it out and are named by their visible text. */
  label?: string;
  /** Native tooltip: the server's quote for a chip. */
  title?: string;
  className?: string;
  style?: React.CSSProperties;
  children: ReactNode;
}

/** A button when the parent handles the click, a link when there is an href, plain text otherwise. */
export function CitationAction({ citation, onCitationClick, label, title, className, style, children }: CitationActionProps) {
  if (citation.status === 'available' && onCitationClick) {
    return (
      <button type="button" onClick={() => onCitationClick(citation)} aria-label={label} title={title} className={className} style={style}>
        {children}
      </button>
    );
  }
  if (citation.status === 'available' && citation.href) {
    return (
      <a href={citation.href} aria-label={label} title={title} className={className} style={style}>
        {children}
      </a>
    );
  }
  return (
    <span aria-label={label} title={title} className={className} style={style}>
      {children}
    </span>
  );
}

const MUTED = { opacity: 0.7 } as const;

function SourceRow({ citation, onCitationClick }: { citation: GroundedCitation; onCitationClick?: (c: GroundedCitation) => void }) {
  const rowStyle = { background: 'var(--surface-2, rgba(127,127,127,0.12))' } as const;
  const rowClass = 'block w-full text-left text-[13px] leading-[18px] p-2 rounded-[var(--r-md,8px)] transition-opacity hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

  if (citation.status === 'source_unavailable') {
    return (
      <CitationAction citation={citation} className={rowClass} style={{ ...rowStyle, ...MUTED }}>
        <span className="font-medium">[{citation.marker}]</span> Source no longer available
      </CitationAction>
    );
  }

  const date = formatMeetingDate(citation.meeting?.date);
  const title = citation.document ? citation.document.name : (citation.meeting?.title ?? 'Untitled meeting');
  const where = citation.document
    ? citation.location?.available
      ? [citation.location.page !== undefined ? `p. ${citation.location.page}` : null, citation.location.section].filter(Boolean).join(' · ')
      : 'location not available'
    : null;
  // Memories and screen captures carry their kind in the heading and have no speaker.
  const special = citationHeading(citation);
  const who = special ? '' : [citation.speaker, typeof citation.startSeconds === 'number' ? formatMoment(citation.startSeconds) : null].filter(Boolean).join(' · ');

  return (
    <CitationAction citation={citation} onCitationClick={onCitationClick} className={rowClass} style={rowStyle}>
      <span className="block font-medium" style={{ color: 'var(--accent, #4f46e5)' }}>
        [{citation.marker}] {special ?? title}
        {special ? '' : date ? ` · ${date}` : ''}
        {where ? ` · ${where}` : ''}
      </span>
      {who && <span className="block" style={MUTED}>{who}</span>}
      <span className="block italic line-clamp-3">&ldquo;{citation.quote}&rdquo;</span>
      {citation.changedSinceAnswer && (
        <span className="block" style={MUTED}>
          This line changed since the answer was written.
        </span>
      )}
    </CitationAction>
  );
}

export function CitationList({
  citations,
  onCitationClick,
}: {
  citations: GroundedCitation[];
  onCitationClick?: (citation: GroundedCitation) => void;
}) {
  if (citations.length === 0) return null;
  const { visible, hidden, hiddenCount } = visibleSources(citations);
  return (
    <div className="mt-3 space-y-2 pt-3" style={{ borderTop: '1px solid var(--line, rgba(127,127,127,0.3))' }}>
      <p className="text-[12px] leading-[16px] font-medium" style={MUTED}>
        Sources
      </p>
      <ol className="space-y-1" aria-label="Sources">
        {visible.map((c) => (
          <li key={c.id}>
            <SourceRow citation={c} onCitationClick={onCitationClick} />
          </li>
        ))}
      </ol>
      {hiddenCount > 0 && (
        <details className="text-[13px] leading-[18px]">
          <summary className="cursor-pointer select-none" style={MUTED}>
            {hiddenCount} more {hiddenCount === 1 ? 'source' : 'sources'}
          </summary>
          <ol className="mt-1 space-y-1" aria-label="More sources">
            {hidden.map((c) => (
              <li key={c.id}>
                <SourceRow citation={c} onCitationClick={onCitationClick} />
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
