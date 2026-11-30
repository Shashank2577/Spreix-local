'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, Loader2 } from 'lucide-react';
import type { RecapStatus } from '@/lib/email/send-post-meeting';
import type { SkipReason } from '@/lib/email/recap-recipients';

/** Why a person on the meeting was not emailed, in words an owner can act on. */
export const NOT_SENT_COPY: Partial<Record<SkipReason, string>> = {
  policy: "your workspace's recap policy limits recaps to the host",
  external: "your workspace's recap policy only emails people inside it",
  owner_opted_out: 'you turned off emailing recaps to other people',
  no_calendar: "this meeting didn't come from a calendar event",
  suppressed: 'they unsubscribed from recaps',
  declined: 'they declined the invitation',
  low_confidence: "we weren't sure this email address is theirs",
  over_limit: 'the meeting has too many people to email automatically',
  group: "it's a group or distribution list, so we can't tell who it would reach",
  duplicate: 'they already got a recap of this meeting from another Spreix user',
  too_old: 'the meeting ended too long ago to email automatically (you can still send it by hand)',
  not_in_meeting: "they weren't on this meeting and aren't in your workspace",
  cooldown: 'they were sent this recap a moment ago',
};

export const SOURCE_COPY: Record<string, string> = {
  owner: 'You',
  organizer: 'Organizer',
  calendar: 'Invited',
  participant: 'Participant',
  manual: 'Added by you',
};

/** Reasons worth showing: the rest (role mailboxes, rooms, the bot) are noise. */
export function visibleNotSent(notSent: RecapStatus['notSent']): RecapStatus['notSent'] {
  return notSent.filter((n) => n.reason in NOT_SENT_COPY);
}

export function statusLabel(status: string, sentAt: string | null): string {
  if (status === 'sent') {
    return sentAt ? `Sent ${new Date(sentAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : 'Sent';
  }
  if (status === 'failed') return 'Failed';
  if (status === 'sending') return 'Sending';
  return 'Waiting';
}

/** Split a pasted list (commas, semicolons, spaces, newlines) into addresses. */
export function parseEmailList(text: string): string[] {
  return Array.from(new Set(text.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean)));
}

interface Props {
  recordingId: string;
}

/**
 * Who got this meeting's recap email, and a way to send it to more people —
 * the only way for a meeting with no calendar, where nobody's address is known.
 * Reads/writes /api/recordings/[id]/recap (owner only).
 */
export function RecapDeliveryCard({ recordingId }: Props) {
  const queryClient = useQueryClient();
  const queryKey = ['recording', recordingId, 'recap'] as const;
  const [emailsText, setEmailsText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: async (): Promise<RecapStatus> => {
      const res = await spreixFetch(`/api/recordings/${recordingId}/recap`);
      if (!res.ok) throw new Error('Failed to load recap delivery');
      return (await res.json()).data as RecapStatus;
    },
    retry: false,
  });

  async function send(emails: string[]) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await spreixFetch(`/api/recordings/${recordingId}/recap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emails }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(body?.error?.message ?? 'Could not send the recap');
        return;
      }
      const { sent = [], failed = [], rejected = [] } = body.data ?? {};
      const parts: string[] = [];
      if (sent.length) parts.push(`Sent to ${sent.length} ${sent.length === 1 ? 'person' : 'people'}.`);
      if (failed.length) parts.push(`${failed.length} could not be sent.`);
      for (const r of rejected as Array<{ email: string; reason: SkipReason }>) {
        parts.push(`${r.email}: ${r.reason === 'invalid' ? 'not a valid email address' : (NOT_SENT_COPY[r.reason] ?? 'not eligible')}.`);
      }
      setMessage(parts.join(' ') || 'Nothing to send.');
      if (sent.length) setEmailsText('');
      await queryClient.invalidateQueries({ queryKey });
    } catch {
      setMessage('Could not send the recap');
    } finally {
      setBusy(false);
    }
  }

  // The card is a convenience: if the status cannot load, stay out of the way.
  if (isLoading || !data) return null;

  const notSent = visibleNotSent(data.notSent);
  const canAdd = data.policy.recipients !== 'owner_only';
  const onlyOwner = data.deliveries.every((d) => d.source === 'owner');

  return (
    <section
      aria-label="Recap email"
      className="rounded-[var(--r-md)] p-3 space-y-2"
      style={{ background: 'var(--surface-1)', border: '1px solid var(--line)', fontFamily: 'var(--font-v2-sans)' }}
    >
      <div className="flex items-center gap-2">
        <Mail size={15} style={{ color: 'var(--ink-3)' }} aria-hidden="true" />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ink-1)' }}>
          Recap email
        </p>
      </div>

      {!data.hasCalendar && onlyOwner && (
        <p className="text-[12px] leading-relaxed" style={{ color: 'var(--ink-2)' }}>
          This meeting didn&apos;t come from a calendar event, so we don&apos;t know who was in it and only you
          get the recap. {canAdd ? 'You can add people from your workspace below.' : ''}
        </p>
      )}

      {data.deliveries.length === 0 ? (
        <p className="text-[12px]" style={{ color: 'var(--ink-3)' }}>
          No recap has been emailed yet. It is sent when the analysis finishes.
        </p>
      ) : (
        <ul className="space-y-1">
          {data.deliveries.map((d) => (
            <li key={d.email} className="flex items-center justify-between gap-2 text-[12px]">
              <span className="min-w-0 truncate" style={{ color: 'var(--ink-1)' }} title={d.error ?? undefined}>
                {d.name ? `${d.name} ` : ''}
                <span style={{ color: 'var(--ink-3)' }}>
                  {d.email} · {SOURCE_COPY[d.source] ?? d.source}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span style={{ color: d.status === 'failed' ? 'var(--danger)' : 'var(--ink-3)' }}>
                  {statusLabel(d.status, d.sentAt)}
                </span>
                {d.source !== 'owner' && canAdd && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => send([d.email])}
                    className="underline disabled:opacity-50"
                    style={{ color: 'var(--ink-2)' }}
                    aria-label={`Resend the recap to ${d.email}`}
                  >
                    {d.status === 'sent' ? 'Resend' : 'Retry'}
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {notSent.length > 0 && (
        <details className="text-[12px]" style={{ color: 'var(--ink-3)' }}>
          <summary className="cursor-pointer">Not emailed ({notSent.length})</summary>
          <ul className="mt-1 space-y-0.5">
            {notSent.map((n) => (
              <li key={n.email}>
                {n.email}: {NOT_SENT_COPY[n.reason]}
              </li>
            ))}
          </ul>
        </details>
      )}

      {canAdd ? (
        <form
          className="flex gap-2 pt-1"
          onSubmit={(e) => {
            e.preventDefault();
            const emails = parseEmailList(emailsText);
            if (emails.length) void send(emails);
          }}
        >
          <input
            type="text"
            value={emailsText}
            onChange={(e) => setEmailsText(e.target.value)}
            placeholder="Add people from this meeting or your workspace"
            aria-label="Email addresses to send the recap to"
            className="min-w-0 flex-1 rounded-[var(--r-sm)] px-2 py-1 text-[12px]"
            style={{ background: 'var(--surface-0)', border: '1px solid var(--line)', color: 'var(--ink-1)' }}
          />
          <button
            type="submit"
            disabled={busy || parseEmailList(emailsText).length === 0}
            className="inline-flex items-center gap-1 rounded-[var(--r-sm)] px-2.5 py-1 text-[12px] font-medium disabled:opacity-50"
            style={{ background: 'var(--ink-1)', color: 'var(--surface-1)' }}
          >
            {busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}
            Send recap
          </button>
        </form>
      ) : (
        <p className="text-[12px]" style={{ color: 'var(--ink-3)' }}>
          Your workspace limits recap emails to the host, so recipients can&apos;t be added.
        </p>
      )}

      {message && (
        <p role="status" className="text-[12px]" style={{ color: 'var(--ink-2)' }}>
          {message}
        </p>
      )}
    </section>
  );
}
