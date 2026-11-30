'use client';

/**
 * One assistant answer with its verified sources (spec 003, D18). Shared by
 * the recording chat (v1 and v2), the project chat and, later, thread replies,
 * so every surface shows citations the same way.
 *
 * The text is rendered from `content`: `[n]` markers become buttons or links to
 * the matching source. A message saved before grounding existed arrives with
 * no citations and renders as plain text.
 */

import type { GroundedCitation, ServedStatus } from '@/lib/grounding/types';
import { CitationAction, CitationList } from './CitationList';
import { citationLabel } from './format';
import { GroundingBadge } from './GroundingBadge';

export interface GroundedAnswerView {
  content: string;
  citations: GroundedCitation[];
  groundingStatus?: ServedStatus | null;
  coverage?: { complete: boolean; notes: string[] } | null;
  /** What the question asked about that the evidence does not cover (spec 005). */
  gaps?: string[] | null;
}

/** `[3]` markers and the ` [unverified]` flag the server writes into the text. */
const TOKEN = /(\[\d+\]|\[unverified\])/g;

export function GroundedAnswer({
  answer,
  onCitationClick,
}: {
  answer: GroundedAnswerView;
  onCitationClick?: (citation: GroundedCitation) => void;
}) {
  const byMarker = new Map(answer.citations.map((c) => [c.marker, c]));
  const parts = answer.content.split(TOKEN);

  return (
    <>
      <p className="text-[15px] leading-[22px] whitespace-pre-wrap">
        {parts.map((part, i) => {
          if (part === '[unverified]') {
            // Only a statement no source supports is marked, and quietly: a dotted
            // underlined word, not a coloured pill after every sentence.
            return (
              <span
                key={i}
                className="mx-1 align-baseline text-[12px] leading-[16px] underline decoration-dotted underline-offset-2"
                style={{ color: 'var(--ink-3, #71717a)' }}
                title="No source in this meeting backs the statement before this"
                data-unverified-marker
              >
                unverified
                <span className="sr-only"> (no source backs the statement before this)</span>
              </span>
            );
          }
          const m = /^\[(\d+)\]$/.exec(part);
          const citation = m ? byMarker.get(Number(m[1])) : undefined;
          if (!citation) return part;
          return (
            <CitationAction
              key={i}
              citation={citation}
              onCitationClick={onCitationClick}
              label={citationLabel(citation)}
              title={citation.quote ? `\u201c${citation.quote}\u201d` : undefined}
              className="mx-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-[var(--r-sm,5px)] px-1 align-baseline text-[12px] font-medium leading-[16px] hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
              style={{ background: 'var(--accent-soft, #f4f4f5)', color: 'var(--accent, #18181b)', outlineColor: 'var(--accent, #18181b)' }}
            >
              {citation.marker}
            </CitationAction>
          );
        })}
      </p>
      {answer.gaps && answer.gaps.length > 0 && (
        <p className="mt-2 text-[12px] leading-[16px]" style={{ color: 'var(--ink-3, #71717a)' }} data-gaps>
          Not covered: {answer.gaps.join('; ')}
        </p>
      )}
      {answer.coverage && !answer.coverage.complete && answer.coverage.notes.length > 0 && (
        <ul className="mt-2 space-y-1 text-[12px] leading-[16px]" style={{ opacity: 0.75 }} aria-label="Coverage">
          {answer.coverage.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      <GroundingBadge status={answer.groundingStatus} />
      <CitationList citations={answer.citations} onCitationClick={onCitationClick} />
    </>
  );
}
