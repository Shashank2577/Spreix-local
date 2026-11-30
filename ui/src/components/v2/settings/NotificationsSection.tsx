'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { useEffect, useState } from 'react';
import { Switch } from '@/components/ui/v2/switch';
import { Button } from '@/components/ui/v2/button';
import type { NotificationPrefs } from './types';
import { RecapPolicyCard } from './RecapPolicyCard';

interface ToggleRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onCheckedChange: (val: boolean) => void;
}

function ToggleRow({
  id,
  label,
  description,
  checked,
  onCheckedChange,
}: ToggleRowProps) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="flex-1">
        <label
          htmlFor={id}
          className="text-sm font-medium text-[var(--ink-1)] cursor-pointer"
        >
          {label}
        </label>
        <p className="text-xs text-[var(--ink-3)] mt-0.5">{description}</p>
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        className="shrink-0 mt-0.5"
      />
    </div>
  );
}

const DEFAULTS: NotificationPrefs = {
  email: true,
  recordingComplete: true,
  meetingReminders: true,
  // On by default: everyone in the meeting gets the recap unless the
  // organization's policy (below) or this switch says otherwise.
  emailParticipants: true,
};

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export function NotificationsSection() {
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    spreixFetch('/api/user/settings')
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load');
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (data?.notifications && typeof data.notifications === 'object') {
          setPrefs({ ...DEFAULTS, ...data.notifications });
        }
        setLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const set =
    (key: keyof NotificationPrefs) => (val: boolean) => {
      setPrefs((p) => ({ ...p, [key]: val }));
      if (saveState === 'saved' || saveState === 'error') setSaveState('idle');
    };

  const handleSave = async () => {
    setSaveState('saving');
    setErrorMessage(null);
    try {
      const res = await spreixFetch('/api/user/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notifications: prefs }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to save');
      }
      const data = await res.json();
      if (data?.notifications) {
        setPrefs({ ...DEFAULTS, ...data.notifications });
      }
      setSaveState('saved');
      setTimeout(() => setSaveState((s) => (s === 'saved' ? 'idle' : s)), 2000);
    } catch (err) {
      setSaveState('error');
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save');
    }
  };

  return (
    <section aria-labelledby="notifications-heading">
      <h2
        id="notifications-heading"
        className="text-base font-semibold text-[var(--ink-1)] mb-5"
      >
        Notifications
      </h2>

      <div className="max-w-lg">
        <div className="bg-[var(--surface-1)] border border-[var(--line)] rounded-xl divide-y divide-[var(--line)] px-4">
          <ToggleRow
            id="notif-email"
            label="Email notifications"
            description="Master switch for all emails Spreix sends you."
            checked={prefs.email}
            onCheckedChange={set('email')}
          />
          <ToggleRow
            id="notif-recording-complete"
            label="Post-meeting recap email"
            description="Receive a summary email when a meeting recording finishes processing."
            checked={prefs.recordingComplete}
            onCheckedChange={set('recordingComplete')}
          />
          <ToggleRow
            id="notif-email-participants"
            label="Email the recap to everyone in the meeting"
            description="People on the calendar invite (and anyone else the meeting platform lists with an email we trust) each get their own copy, sent as “your name via Spreix”, with a link to unsubscribe. Invitees who declined, rooms, groups and no-reply addresses are left out. Turn this off to keep your recaps to yourself, whatever your workspace allows."
            checked={prefs.emailParticipants}
            onCheckedChange={set('emailParticipants')}
          />
          <ToggleRow
            id="notif-reminders"
            label="Meeting reminders"
            description="Get a heads-up before the Spreix bot joins your call."
            checked={prefs.meetingReminders}
            onCheckedChange={set('meetingReminders')}
          />
        </div>

        <div className="mt-5 flex items-center gap-3">
          <Button
            variant="accent"
            onClick={handleSave}
            disabled={!loaded || saveState === 'saving'}
          >
            {saveState === 'saving'
              ? 'Saving...'
              : saveState === 'saved'
                ? 'Saved'
                : 'Save preferences'}
          </Button>
          {saveState === 'error' && errorMessage ? (
            <span className="text-xs text-[var(--danger)]">{errorMessage}</span>
          ) : null}
        </div>

        <RecapPolicyCard />
      </div>
    </section>
  );
}
