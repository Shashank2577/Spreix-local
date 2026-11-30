'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/v2/button';
import { Badge } from '@/components/ui/v2/badge';

export interface HeroMeeting {
  title: string;
  /** e.g. "in 18 min" */
  startsSoon?: string;
  timeRange?: string;
  platform?: string;
  attendeeCount?: number;
  scheduledMeetingId?: string;
}

export interface PriorMeetingContext {
  recordingTitle: string;
  meetingDate: string;
  openDecisions: number;
  overdueActions: number;
  unansweredQuestions: number;
  attendeeNames: string[];
}

interface HeroCardProps {
  meeting: HeroMeeting | null;
  /** Prior-meeting context from GET /api/meetings/context. Null = hide row. */
  priorContext?: PriorMeetingContext | null;
}

/**
 * Full-width accent-gradient hero card. Matches the v2-home.html hero section.
 *
 * When `meeting` is null (no upcoming meeting), renders a quiet one-line card.
 * It never greets: the page title does, once.
 */
export function HeroCard({ meeting, priorContext }: HeroCardProps) {
  if (!meeting) {
    // The page title is the one greeting; this card only reports the calendar.
    return (
      <div
        className="rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)] p-4 sm:p-5"
        style={{ background: 'linear-gradient(160deg, var(--surface-2) 0%, var(--surface-1) 60%)' }}
      >
        <p className="text-[13px] text-[var(--ink-2)]">No meetings on the calendar today.</p>
      </div>
    );
  }

  return (
    <div
      className="relative overflow-hidden rounded-[var(--r-lg)] border border-[var(--line)] p-5"
      style={{
        background: 'linear-gradient(160deg, var(--accent-soft) 0%, var(--surface-1) 50%)',
      }}
    >
      {/* Decorative radial glow top-right */}
      <div
        aria-hidden
        className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full opacity-50"
        style={{
          background: 'radial-gradient(circle, var(--accent-glow, rgba(255,90,31,0.15)) 0%, transparent 60%)',
        }}
      />

      {/* Eyebrow */}
      <p className="font-v2-sans text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">
        Up next{meeting.startsSoon ? ` · ${meeting.startsSoon}` : ''}
      </p>

      {/* Title */}
      <h2 className="mt-1.5 max-w-xl font-v2-serif text-[22px] font-medium leading-[1.25] tracking-[-0.015em] text-[var(--ink-1)] sm:text-[28px]">
        {meeting.title}
      </h2>

      {/* Meta */}
      <p className="mt-1 text-[12.5px] text-[var(--ink-2)]">
        {[
          meeting.timeRange,
          meeting.platform,
          meeting.attendeeCount !== undefined
            ? `${meeting.attendeeCount} attendees`
            : undefined,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>

      {/* Status pills */}
      <div className="mt-4 flex flex-wrap gap-1.5">
        <Badge variant="positive">
          <span className="h-1 w-1 rounded-full bg-[var(--positive)]" />
          Ready to record
        </Badge>
        <Badge variant="info">
          <span className="h-1 w-1 rounded-full bg-[var(--info)]" />
          Auto-join enabled
        </Badge>
      </div>

      {/* Prior-meeting context row — only shown when backend data is available */}
      {priorContext && (
        <p className="mt-3 text-[12px] leading-relaxed" style={{ color: 'var(--ink-2)' }}>
          From your last meeting with{' '}
          <span style={{ color: 'var(--ink-1)', fontWeight: 500 }}>
            {priorContext.attendeeNames.slice(0, 2).join(' & ')}
          </span>
          {priorContext.openDecisions > 0 && (
            <> · {priorContext.openDecisions} decision{priorContext.openDecisions !== 1 ? 's' : ''} open</>
          )}
          {priorContext.overdueActions > 0 && (
            <> · {priorContext.overdueActions} action{priorContext.overdueActions !== 1 ? 's' : ''} overdue</>
          )}
          {priorContext.unansweredQuestions > 0 && (
            <> · {priorContext.unansweredQuestions} question{priorContext.unansweredQuestions !== 1 ? 's' : ''} unanswered</>
          )}
        </p>
      )}

      {/* CTAs */}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="primary" size="lg" asChild>
          <Link href="/v2/calendar">Send Spreix to this call</Link>
        </Button>
        <Button variant="secondary" size="lg" asChild>
          <Link href="/v2/calendar">View schedule</Link>
        </Button>
        <Button variant="ghost" size="lg">
          Skip · don&apos;t record
        </Button>
      </div>
    </div>
  );
}
