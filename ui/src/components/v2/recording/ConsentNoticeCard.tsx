'use client';

import { ShieldCheck, ShieldAlert, ShieldQuestion } from 'lucide-react';
import { summarizeConsent, type ConsentNoticeView, type ConsentState } from '@/lib/consent';

interface ConsentNoticeCardProps {
  source?: string | null;
  status?: string | null;
  notices?: ConsentNoticeView[] | null;
}

const COPY: Record<ConsentState, { title: string; body: string; tone: 'ok' | 'warn' | 'muted' }> = {
  notified: {
    title: 'Participants were notified',
    body: 'The notetaker posted a recording notice in the meeting chat.',
    tone: 'ok',
  },
  failed: {
    title: 'Recording notice could not be posted',
    body: 'The notetaker tried to post a recording notice in the meeting chat and could not. Participants could still see the notetaker in the meeting, but no written notice is on record.',
    tone: 'warn',
  },
  not_notified: {
    title: 'No recording notice on record',
    body: 'There is no record of a recording notice being posted in this meeting.',
    tone: 'warn',
  },
  pending: {
    title: 'Recording notice pending',
    body: 'The notetaker posts a notice in the meeting chat as soon as recording starts.',
    tone: 'muted',
  },
  not_applicable: {
    title: 'No live meeting notice',
    body: 'This recording did not come from a live meeting the notetaker attended, so no in-meeting notice applies. Consent is the responsibility of whoever recorded it.',
    tone: 'muted',
  },
};

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

/**
 * Consent evidence for one recording — whether the people in the meeting were
 * told it was being recorded, how, and when. Reads RecordingConsentNotice rows
 * via GET /api/recordings/[id]; never infers a notice that was not recorded.
 */
export function ConsentNoticeCard({ source, status, notices }: ConsentNoticeCardProps) {
  const summary = summarizeConsent({ source, status, notices });
  const copy = COPY[summary.state];
  const Icon = copy.tone === 'ok' ? ShieldCheck : copy.tone === 'warn' ? ShieldAlert : ShieldQuestion;
  const color =
    copy.tone === 'ok' ? 'var(--accent)' : copy.tone === 'warn' ? 'var(--warn)' : 'var(--ink-3)';
  const posted = summary.notices.find((n) => n.status === 'posted');
  const lastFailure = [...summary.notices].reverse().find((n) => n.status === 'failed');

  return (
    <section
      aria-label="Recording consent"
      className="rounded-[var(--r-md)] p-3 space-y-1.5"
      style={{ background: 'var(--surface-1)', border: '1px solid var(--line)', fontFamily: 'var(--font-v2-sans)' }}
    >
      <div className="flex items-center gap-2">
        <Icon size={15} style={{ color }} aria-hidden="true" />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ink-1)' }}>
          {copy.title}
        </p>
      </div>
      <p className="text-[12px] leading-relaxed" style={{ color: 'var(--ink-2)' }}>
        {copy.body}
      </p>
      {posted && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[12px]" style={{ color: 'var(--ink-2)' }}>
          <dt style={{ color: 'var(--ink-3)' }}>When</dt>
          <dd>{formatTime(posted.noticedAt)}</dd>
          {posted.audienceCount !== null && (
            <>
              <dt style={{ color: 'var(--ink-3)' }}>In the meeting</dt>
              <dd>
                {posted.audienceCount} participant{posted.audienceCount === 1 ? '' : 's'}
              </dd>
            </>
          )}
          <dt style={{ color: 'var(--ink-3)' }}>Message</dt>
          <dd className="italic">“{posted.message}”</dd>
        </dl>
      )}
      {summary.state === 'failed' && lastFailure?.error && (
        <p className="text-[11px]" style={{ color: 'var(--ink-3)' }}>
          Reason: {lastFailure.error}
        </p>
      )}
    </section>
  );
}
