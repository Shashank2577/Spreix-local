'use client';

/**
 * The structured half of the recap (spec 005, Story 1): chapters that seek the
 * player, key topics, and the highlights and insights grouped by what they are,
 * each with "said at mm:ss" that jumps to the moment.
 *
 * Type scale from redesign/04-design-system.md: 18/24 section heading (Newsreader),
 * 15/22 body, 13/18 small, 12/16 meta, mono 13/18 for timestamps; 4px spacing.
 */

import { QUOTE_LABELS } from '@/lib/source-quote';
import {
  clock,
  type Chapter,
  type KeyTopic,
  type RecapGroup,
  type RecapGroupId,
  type RecapItem,
} from './recap-helpers';

const SECTION_HEADING = 'font-v2-serif text-[18px] leading-[24px] font-medium';
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

const RAIL: Record<RecapGroupId, string> = {
  decisions: 'var(--positive)',
  actions: 'var(--ink-3)',
  risks: 'var(--danger)',
  questions: 'var(--info)',
  keyPoints: 'var(--ink-4)',
};

/** Time control: mono, a real button, named by the moment it goes to. */
function MomentButton({ seconds, prefix, onClick }: { seconds: number; prefix?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Jump to ${clock(seconds)}`}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`inline-flex items-center gap-1 rounded-[var(--r-sm)] px-1 font-mono text-[13px] leading-[18px] hover:opacity-80 ${FOCUS}`}
      style={{ color: 'var(--accent)', outlineColor: 'var(--accent)' }}
    >
      {prefix ? <span className="font-sans text-[12px] leading-[16px]" style={{ color: 'var(--ink-3)' }}>{prefix}</span> : null}
      {clock(seconds)}
    </button>
  );
}

// ── chapters ────────────────────────────────────────────────────────────────

export function ChapterList({
  chapters,
  activeIndex = -1,
  onSeek,
}: {
  chapters: Chapter[];
  /** The chapter the player is in, when known. */
  activeIndex?: number;
  /** Move the player to the start of a chapter (seconds). */
  onSeek: (seconds: number) => void;
}) {
  if (chapters.length === 0) return null;
  return (
    <section aria-labelledby="recap-chapters">
      <h2 id="recap-chapters" className={SECTION_HEADING} style={{ color: 'var(--ink-1)' }}>
        Chapters
      </h2>
      <ol className="mt-3" style={{ borderTop: '1px solid var(--line)' }}>
        {chapters.map((chapter, i) => (
          <li key={chapter.id} style={{ borderBottom: '1px solid var(--line)' }}>
            <button
              type="button"
              onClick={() => onSeek(chapter.startTime)}
              aria-label={`${chapter.title}, ${clock(chapter.startTime)} to ${clock(chapter.endTime)}. Play from here`}
              aria-current={i === activeIndex ? 'true' : undefined}
              className={`grid w-full grid-cols-1 gap-1 px-3 py-3 text-left hover:bg-[var(--surface-2)] sm:grid-cols-[112px_1fr] sm:gap-4 ${FOCUS}`}
              style={{ outlineColor: 'var(--accent)', background: i === activeIndex ? 'var(--surface-2)' : undefined }}
            >
              <span className="font-mono text-[13px] leading-[18px]" style={{ color: 'var(--accent)' }}>
                {clock(chapter.startTime)}&ndash;{clock(chapter.endTime)}
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] leading-[22px] font-medium" style={{ color: 'var(--ink-1)' }}>
                  {chapter.title}
                </span>
                {chapter.description && (
                  <span className="mt-1 block text-[13px] leading-[18px]" style={{ color: 'var(--ink-2)' }}>
                    {chapter.description}
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ── key topics ──────────────────────────────────────────────────────────────

export function KeyTopicsList({ topics }: { topics: KeyTopic[] }) {
  if (topics.length === 0) return null;
  return (
    <section aria-labelledby="recap-topics">
      <h2 id="recap-topics" className={SECTION_HEADING} style={{ color: 'var(--ink-1)' }}>
        Key topics
      </h2>
      <ul className="mt-3 space-y-3">
        {topics.map((t) => (
          <li key={t.topic}>
            <p className="text-[15px] leading-[22px] font-medium" style={{ color: 'var(--ink-1)' }}>
              {t.topic}
            </p>
            {t.context && (
              <p className="text-[13px] leading-[18px]" style={{ color: 'var(--ink-2)' }}>
                {t.context}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── highlights and insights ─────────────────────────────────────────────────

function RecapItemRow({ item, onJump }: { item: RecapItem; onJump?: (seconds: number, segmentId: string | null) => void }) {
  const ev = item.evidence;
  const unverified = ev?.state === 'unverified';
  const label = ev?.state === 'unverified' ? QUOTE_LABELS.unverified : ev?.state === 'edited' ? QUOTE_LABELS.edited : null;
  const saidAt = ev?.saidAt ?? null;
  return (
    <li className="flex gap-3 py-3" style={{ borderBottom: '1px solid var(--line)' }} data-recap-item={item.group}>
      <span aria-hidden="true" className="w-[3px] shrink-0 self-stretch rounded-sm" style={{ background: RAIL[item.group] }} />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] leading-[22px]" style={{ color: 'var(--ink-1)' }}>
          {item.content}
          {item.severity && item.severity !== 'low' && (
            <span
              className="ml-2 inline-flex items-center rounded-[var(--r-pill)] px-2 text-[12px] leading-[16px] font-medium align-middle"
              style={{
                background: item.severity === 'high' ? 'var(--danger-soft)' : 'var(--warn-soft)',
                color: item.severity === 'high' ? 'var(--danger)' : 'var(--warn)',
              }}
            >
              {item.severity === 'high' ? 'High' : 'Medium'}
            </span>
          )}
        </p>
        {ev && (ev.quote || saidAt !== null) && (
          <div className="mt-2 space-y-1" data-source-quote={ev.state}>
            {ev.quote && (
              <q
                className="block break-words py-1 pl-3 pr-2 text-[13px] leading-[18px] [quotes:none] before:content-['\201C'] after:content-['\201D']"
                style={
                  unverified
                    ? { color: 'var(--ink-2)', borderLeft: '2px dashed var(--warn)', background: 'var(--warn-soft)', fontStyle: 'italic' }
                    : { color: 'var(--ink-2)', borderLeft: '2px solid var(--line)' }
                }
              >
                {ev.quote}
              </q>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] leading-[16px]" style={{ color: 'var(--ink-3)' }}>
              {ev.speaker && <span className="font-medium">{ev.speaker}</span>}
              {saidAt !== null && <MomentButton seconds={saidAt} prefix="said at" onClick={() => onJump?.(saidAt, ev.segmentId)} />}
              {label && <span>{label}</span>}
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

export function RecapGroups({ groups, onJump }: { groups: RecapGroup[]; onJump?: (seconds: number, segmentId: string | null) => void }) {
  if (groups.length === 0) return null;
  return (
    <>
      {groups.map((group) => (
        <section key={group.id} aria-labelledby={`recap-${group.id}`}>
          <h2 id={`recap-${group.id}`} className={SECTION_HEADING} style={{ color: 'var(--ink-1)' }}>
            {group.label}
          </h2>
          <ul className="mt-2" style={{ borderTop: '1px solid var(--line)' }}>
            {group.items.map((item) => (
              <RecapItemRow key={`${item.source}-${item.id}`} item={item} onJump={onJump} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
