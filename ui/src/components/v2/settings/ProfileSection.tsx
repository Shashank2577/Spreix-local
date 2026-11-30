'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { Input } from '@/components/ui/v2/input';
import { Label } from '@/components/ui/v2/label';
import { useV2UserContext } from '@/components/v2/UserContext';
import { SessionsSection } from './SessionsSection';

interface UserSettingsResponse {
  name: string | null;
  email: string;
  defaultBotName: string | null;
}

export function ProfileSection() {
  const { name: ctxName, email } = useV2UserContext();

  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'error' | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await spreixFetch('/api/user/settings');
        if (!res.ok) throw new Error('Failed to load settings');
        const data = (await res.json()) as UserSettingsResponse;
        if (cancelled) return;
        setDisplayName(data.name ?? ctxName ?? '');
      } catch {
        if (!cancelled) setDisplayName(ctxName ?? '');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ctxName]);

  const initials = (displayName || email || 'U')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  async function handleSave() {
    setSaving(true);
    setSaveStatus(null);
    try {
      const res = await spreixFetch('/api/user/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: displayName,
        }),
      });
      if (!res.ok) throw new Error('Failed to save');
      setSaveStatus('saved');
    } catch {
      setSaveStatus('error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="profile-heading">
      <h2
        id="profile-heading"
        className="text-base font-semibold text-[var(--ink-1)] mb-5"
      >
        Profile
      </h2>

      <div className="space-y-6 max-w-lg">
        {/* Avatar */}
        <div className="flex items-center gap-4">
          <div className="relative">
            <div
              className="w-16 h-16 rounded-full bg-[var(--accent)] text-[var(--on-accent)] flex items-center justify-center text-xl font-bold select-none"
              aria-hidden="true"
            >
              {initials}
            </div>
            <button
              className="absolute bottom-0 right-0 w-6 h-6 rounded-full bg-[var(--surface-1)] border border-[var(--line)] flex items-center justify-center shadow-sm cursor-not-allowed opacity-60"
              aria-label="Change avatar (coming soon)"
              title="Avatar upload — coming soon"
              disabled
            >
              <Camera className="h-3 w-3 text-[var(--ink-2)]" />
            </button>
          </div>
          <div>
            <p className="text-sm font-medium text-[var(--ink-1)]">
              {displayName || email || 'Your Name'}
            </p>
            <p className="text-xs text-[var(--ink-3)] mt-0.5">
              Avatar upload coming soon
            </p>
          </div>
        </div>

        {/* Display name */}
        <div className="space-y-1.5">
          <Label htmlFor="display-name">Display name</Label>
          <Input
            id="display-name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Your name"
            disabled={loading}
          />
        </div>

        {/* Email — read-only */}
        <div className="space-y-1.5">
          <Label htmlFor="email">Email address</Label>
          <Input
            id="email"
            type="email"
            value={email}
            readOnly
            disabled
            className="opacity-60 cursor-not-allowed"
          />
          <p className="text-xs text-[var(--ink-3)]">
            Email is managed by your account provider and cannot be changed here.
          </p>
        </div>

        {/* Save */}
        <Button
          variant="accent"
          disabled={saving || loading}
          onClick={handleSave}
        >
          {saving ? 'Saving…' : saveStatus === 'saved' ? 'Saved!' : 'Save changes'}
        </Button>
        {saveStatus === 'error' && (
          <p className="text-xs text-[var(--danger)]">Failed to save changes.</p>
        )}
      </div>

      <SessionsSection />
    </section>
  );
}
