'use client';

/**
 * Settings → Notifications → "Who receives meeting recaps" (workspace policy).
 *
 *   GET   /api/org/recap  any member sees the policy
 *   PATCH /api/org/recap  owner/admin changes it (audited server-side)
 *
 * The policy is the workspace's ceiling: a meeting owner can still switch
 * "email the recap to everyone in the meeting" off for themselves (above), but
 * cannot email further than this allows.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useEffect, useState } from 'react';
import { Switch } from '@/components/ui/v2/switch';
import { Button } from '@/components/ui/v2/button';
import { RECAP_RECIPIENT_MODES, type RecapRecipientMode } from '@/lib/email/recap-policy';

export const RECAP_MODE_COPY: Record<RecapRecipientMode, { label: string; description: string }> = {
  all_participants: {
    label: 'Everyone in the meeting',
    description:
      'Calendar attendees, the organizer and anyone else whose email we know each get their own copy. This is the default.',
  },
  internal_only: {
    label: 'People in your workspace only',
    description:
      'Only attendees who belong to your workspace or its allowed domains. Guests from other companies are not emailed.',
  },
  owner_only: {
    label: 'Only the person who recorded it',
    description: 'Nobody else is emailed, and hosts cannot send recaps to other people.',
  },
};

interface RecapPolicyResponse {
  recipients: RecapRecipientMode;
  includeLink: boolean;
  canEdit: boolean;
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export function RecapPolicyCard() {
  const [policy, setPolicy] = useState<RecapPolicyResponse | null>(null);
  const [draft, setDraft] = useState<{ recipients: RecapRecipientMode; includeLink: boolean } | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    spreixFetch('/api/org/recap')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: RecapPolicyResponse | null) => {
        if (cancelled || !data) return;
        setPolicy(data);
        setDraft({ recipients: data.recipients, includeLink: data.includeLink });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // No workspace (or the request failed): there is no policy to show.
  if (!policy || !draft) return null;

  const dirty = draft.recipients !== policy.recipients || draft.includeLink !== policy.includeLink;
  const linkRelevant = draft.recipients !== 'owner_only';

  const save = async () => {
    setSaveState('saving');
    setError(null);
    try {
      const res = await spreixFetch('/api/org/recap', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || data?.error || 'Failed to save');
      setPolicy(data as RecapPolicyResponse);
      setSaveState('saved');
      setTimeout(() => setSaveState((s) => (s === 'saved' ? 'idle' : s)), 2000);
    } catch (e) {
      setSaveState('error');
      setError(e instanceof Error ? e.message : 'Failed to save');
    }
  };

  return (
    <section aria-labelledby="recap-policy-heading" className="mt-8">
      <h3 id="recap-policy-heading" className="text-sm font-semibold text-[var(--ink-1)]">
        Who receives meeting recaps
      </h3>
      <p className="text-xs text-[var(--ink-3)] mt-1 mb-3">
        After a meeting is analysed, Spreix emails the recap. This is your workspace&apos;s limit on who
        can receive it. Each person gets their own message from the host, can reply to the host, and can
        unsubscribe with one click.
        {!policy.canEdit ? ' Ask a workspace admin to change it.' : ''}
      </p>

      <div className="bg-[var(--surface-1)] border border-[var(--line)] rounded-xl px-4 divide-y divide-[var(--line)]">
        <fieldset className="py-3" disabled={!policy.canEdit}>
          <legend className="sr-only">Recap recipients</legend>
          {RECAP_RECIPIENT_MODES.map((mode) => (
            <label key={mode} className="flex items-start gap-3 py-2 cursor-pointer">
              <input
                type="radio"
                name="recap-recipients"
                value={mode}
                checked={draft.recipients === mode}
                onChange={() => {
                  setDraft({ ...draft, recipients: mode });
                  setSaveState('idle');
                }}
                className="mt-1"
              />
              <span>
                <span className="block text-sm font-medium text-[var(--ink-1)]">
                  {RECAP_MODE_COPY[mode].label}
                </span>
                <span className="block text-xs text-[var(--ink-3)] mt-0.5">
                  {RECAP_MODE_COPY[mode].description}
                </span>
              </span>
            </label>
          ))}
        </fieldset>

        {linkRelevant ? (
          <div className="flex items-start justify-between gap-4 py-3">
            <div className="flex-1">
              <label
                htmlFor="recap-include-link"
                className="text-sm font-medium text-[var(--ink-1)] cursor-pointer"
              >
                Include a link to the recording
              </label>
              <p className="text-xs text-[var(--ink-3)] mt-0.5">
                Recipients other than the host get a private link (valid for 30 days) to the recap page.
                Turn off to send the summary in the email only, with no link.
              </p>
            </div>
            <Switch
              id="recap-include-link"
              checked={draft.includeLink}
              disabled={!policy.canEdit}
              onCheckedChange={(v) => {
                setDraft({ ...draft, includeLink: v });
                setSaveState('idle');
              }}
              className="shrink-0 mt-0.5"
            />
          </div>
        ) : null}
      </div>

      {policy.canEdit ? (
        <div className="mt-4 flex items-center gap-3">
          <Button variant="accent" onClick={save} disabled={!dirty || saveState === 'saving'}>
            {saveState === 'saving' ? 'Saving...' : saveState === 'saved' ? 'Saved' : 'Save recap policy'}
          </Button>
          {saveState === 'error' && error ? (
            <span className="text-xs text-[var(--danger)]">{error}</span>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
