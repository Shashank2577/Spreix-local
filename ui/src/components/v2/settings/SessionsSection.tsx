'use client';

/**
 * Active sessions + "sign out everywhere" (go-live review #24).
 * Backed by GET/DELETE /api/auth/sessions and DELETE /api/auth/sessions/[id].
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { spreixNavigate } from '@/native/web-links';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/v2/button';

interface SessionRow {
  id: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  current: boolean;
}

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function SessionsSection() {
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await spreixFetch('/api/auth/sessions', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load sessions');
      const data = (await res.json()) as { sessions: SessionRow[] };
      setSessions(data.sessions);
    } catch {
      setError('Could not load your sessions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function revokeOne(id: string, current: boolean) {
    setBusy(id);
    setError(null);
    try {
      const res = await spreixFetch(`/api/auth/sessions/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed');
      if (current) {
        spreixNavigate('/login');
        return;
      }
      await load();
    } catch {
      setError('Could not sign that session out.');
    } finally {
      setBusy(null);
    }
  }

  async function revokeAll() {
    setBusy('all');
    setError(null);
    try {
      const res = await spreixFetch('/api/auth/sessions', { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed');
      spreixNavigate('/login');
    } catch {
      setError('Could not sign out of all devices.');
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="sessions-heading" className="mt-10 max-w-lg">
      <h3 id="sessions-heading" className="text-sm font-semibold text-[var(--ink-1)] mb-1">
        Active sessions
      </h3>
      <p className="text-xs text-[var(--ink-3)] mb-4">
        Sessions end after 14 days without activity, or 30 days at most.
      </p>

      {loading ? (
        <p className="text-xs text-[var(--ink-3)]">Loading…</p>
      ) : (
        <ul className="space-y-2 mb-4">
          {sessions.map((s) => (
            <li
              key={s.id}
              className="flex items-center justify-between gap-3 rounded-[var(--r-md)] border border-[var(--line)] px-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-sm text-[var(--ink-1)]">
                  {s.current ? 'This device' : 'Signed in'} · since {formatWhen(s.createdAt)}
                </p>
                <p className="text-xs text-[var(--ink-3)]">Last active {formatWhen(s.lastActiveAt)}</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy !== null}
                onClick={() => void revokeOne(s.id, s.current)}
              >
                {busy === s.id ? 'Signing out…' : 'Sign out'}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Button variant="secondary" disabled={busy !== null || loading} onClick={() => void revokeAll()}>
        {busy === 'all' ? 'Signing out…' : 'Sign out of all devices'}
      </Button>
      {error && <p className="text-xs text-[var(--danger)] mt-2">{error}</p>}
    </section>
  );
}
