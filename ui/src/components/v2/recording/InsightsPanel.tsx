'use client';

import { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { SourceQuoteView } from '@/lib/source-quote';
import { ChapterList, KeyTopicsList, RecapGroups } from './RecapSections';
import {
  chapterIndexAt,
  groupRecapItems,
  type Chapter,
  type HighlightLike,
  type KeyTopic,
} from './recap-helpers';

// ── types ────────────────────────────────────────────────────────────────────

export interface InsightItem {
  id: string;
  type: string; // 'risk' | 'opportunity' | 'decision' | 'blocker' | 'sentiment' | 'question' | 'key_point'
  content: string;
  severity?: 'high' | 'medium' | 'low' | null;
  /** Where the insight came from: quote, speaker and moment (spec 002). */
  sourceQuote?: SourceQuoteView | null;
}

interface InsightsPanelProps {
  summary?: string | null;
  insights: InsightItem[];
  /** Kept for callers that pass decisions separately; they are grouped with the insights. */
  decisions?: { id: string; text: string; sourceQuote?: SourceQuoteView | null }[];
  /** Highlights with their evidence (contract C5). */
  highlights?: HighlightLike[];
  /** Chapters in meeting order (contract C5). */
  chapters?: Chapter[];
  keyTopics?: KeyTopic[];
  /** Transcript line id to speaker name, to name who said a bound highlight. */
  speakerBySegment?: ReadonlyMap<string, string>;
  /** Where the player is now, to mark the current chapter. */
  currentSeconds?: number;
  /** Move the player to a chapter start (seconds). */
  onSeek?: (_seconds: number) => void;
  /** Jump to a moment in the recording (seconds) and the transcript line it belongs to. */
  onJump?: (_momentSeconds: number, _segmentId: string | null) => void;
}

// ── skeleton ────────────────────────────────────────────────────────────────

export function InsightsPanelSkeleton() {
  return (
    <div className="space-y-3">
      {[...Array(4)].map((_, i) => (
        <div
          key={i}
          className="h-16 rounded-[var(--r-lg)] animate-pulse"
          style={{ background: 'var(--surface-2)' }}
        />
      ))}
    </div>
  );
}

// ── main component ───────────────────────────────────────────────────────────

/**
 * InsightsPanel — renders the editorial recap, decisions, risks, questions,
 * and other insight types extracted by the analysis pipeline.
 *
 * Data comes from Analysis.summary.executiveSummary (recap text) and
 * Analysis.insights (typed array from the backend).
 */
export function InsightsPanel({
  summary,
  insights,
  decisions = [],
  highlights = [],
  chapters = [],
  keyTopics = [],
  speakerBySegment,
  currentSeconds,
  onSeek,
  onJump,
}: InsightsPanelProps) {
  const groups = useMemo(
    () =>
      groupRecapItems(
        highlights,
        [
          ...decisions
            .filter((d) => !insights.some((i) => i.id === d.id))
            .map((d) => ({ id: d.id, type: 'decision', content: d.text, sourceQuote: d.sourceQuote ?? null })),
          ...insights,
        ],
        speakerBySegment,
      ),
    [highlights, decisions, insights, speakerBySegment],
  );

  const hasContent = summary || chapters.length > 0 || keyTopics.length > 0 || groups.length > 0;

  if (!hasContent) {
    return (
      <div
        className="flex items-center justify-center py-12 text-[15px] leading-[22px] rounded-[var(--r-lg)]"
        style={{
          background: 'var(--surface-1)',
          border: '1px solid var(--line)',
          color: 'var(--ink-3)',
          fontFamily: 'var(--font-v2-sans)',
        }}
      >
        No insights yet — analysis may still be running.
      </div>
    );
  }

  return (
    <div className="space-y-8" style={{ fontFamily: 'var(--font-v2-sans)' }}>
      {/* Editorial recap */}
      {summary && (
        <div>
          <div
            className="relative rounded-[var(--r-lg)] p-6"
            style={{
              background: 'var(--surface-1)',
              border: '1px solid var(--line)',
              borderLeft: '3px solid var(--accent)',
            }}
          >
            <div style={{ paddingLeft: 12 }}>
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  h1: ({ children }) => (
                    <h2
                      className="text-[18px] leading-[24px] font-semibold mt-0 mb-3"
                      style={{ color: 'var(--ink-1)', fontFamily: 'var(--font-v2-sans)' }}
                    >
                      {children}
                    </h2>
                  ),
                  h2: ({ children }) => (
                    <h3
                      className="text-[15px] leading-[22px] font-semibold mt-6 mb-2"
                      style={{ color: 'var(--ink-1)', fontFamily: 'var(--font-v2-sans)' }}
                    >
                      {children}
                    </h3>
                  ),
                  h3: ({ children }) => (
                    <h4
                      className="text-[15px] leading-[22px] font-semibold mt-4 mb-2"
                      style={{ color: 'var(--ink-1)', fontFamily: 'var(--font-v2-sans)' }}
                    >
                      {children}
                    </h4>
                  ),
                  p: ({ children }) => (
                    <p
                      className="text-[15px] leading-[22px] mb-3 last:mb-0"
                      style={{ color: 'var(--ink-1)', fontFamily: 'var(--font-v2-serif)' }}
                    >
                      {children}
                    </p>
                  ),
                  ul: ({ children }) => (
                    <ul className="list-disc pl-6 mb-3 space-y-1 text-[15px] leading-[22px]" style={{ color: 'var(--ink-1)' }}>
                      {children}
                    </ul>
                  ),
                  ol: ({ children }) => (
                    <ol className="list-decimal pl-6 mb-3 space-y-1 text-[15px] leading-[22px]" style={{ color: 'var(--ink-1)' }}>
                      {children}
                    </ol>
                  ),
                  li: ({ children }) => <li style={{ fontFamily: 'var(--font-v2-serif)' }}>{children}</li>,
                  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
                  table: ({ children }) => (
                    <div className="overflow-x-auto mb-3 rounded-[var(--r-md)]" style={{ border: '1px solid var(--line)' }}>
                      <table className="min-w-full text-[13px] leading-[18px] border-collapse">{children}</table>
                    </div>
                  ),
                  thead: ({ children }) => (
                    <thead style={{ background: 'var(--surface-2)' }}>{children}</thead>
                  ),
                  tr: ({ children }) => <tr style={{ borderBottom: '1px solid var(--line)' }}>{children}</tr>,
                  th: ({ children }) => (
                    <th
                      className="px-3 py-2 text-left text-[12px] leading-[16px] font-semibold"
                      style={{ color: 'var(--ink-2)', fontFamily: 'var(--font-v2-sans)' }}
                    >
                      {children}
                    </th>
                  ),
                  td: ({ children }) => (
                    <td className="px-3 py-2 text-[13px] leading-[18px] align-top" style={{ color: 'var(--ink-1)' }}>
                      {children}
                    </td>
                  ),
                  hr: () => <hr className="my-4" style={{ borderColor: 'var(--line)' }} />,
                }}
              >
                {summary}
              </ReactMarkdown>
            </div>
          </div>
        </div>
      )}

      <ChapterList
        chapters={chapters}
        activeIndex={typeof currentSeconds === 'number' ? chapterIndexAt(chapters, currentSeconds) : -1}
        onSeek={(seconds) => onSeek?.(seconds)}
      />
      <KeyTopicsList topics={keyTopics} />
      <RecapGroups groups={groups} onJump={onJump} />
    </div>
  );
}
