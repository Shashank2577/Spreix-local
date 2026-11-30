'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { spreixNavigate } from '@/native/web-links';
import { useState } from 'react';
import { Eye } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';

interface ImpersonationBannerProps {
  /** The `/api/auth/session` payload the shell already holds. */
  session: { name?: string | null; email?: string; impersonating?: boolean } | null;
}

/**
 * Shown on every page while an admin is viewing the app as another user
 * (spec 006). Renders nothing otherwise.
 */
export function ImpersonationBanner({ session }: ImpersonationBannerProps) {
  const [stopping, setStopping] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!session?.impersonating) return null;

  const who = session.name ? `${session.name} (${session.email})` : session.email;

  async function stop() {
    setStopping(true);
    setFailed(false);
    try {
      const res = await spreixFetch('/api/admin/impersonate', { method: 'DELETE' });
      if (!res.ok) throw new Error('stop failed');
      // Hard load: drop every cached query that held the other user's data.
      spreixNavigate('/dashboard/admin');
    } catch {
      setStopping(false);
      setFailed(true);
    }
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[var(--warn,#d97706)] bg-[var(--warn-soft,#fffbeb)] px-3 py-2 text-[13px] text-[var(--ink-1,#18181b)]"
    >
      <p className="flex min-w-0 items-start gap-2">
        <Eye className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warn,#d97706)]" aria-hidden="true" />
        <span className="min-w-0 break-words">
          Viewing as {who}. Changes are turned off.
          {failed && ' Could not stop. Try again.'}
        </span>
      </p>
      <button
        type="button"
        onClick={stop}
        disabled={stopping}
        className="h-10 shrink-0 rounded-[var(--r-md,12px)] border border-[var(--warn,#d97706)] bg-transparent px-4 font-medium hover:bg-[var(--warn,#d97706)]/10 disabled:opacity-60 sm:h-8"
      >
        {stopping ? 'Stopping…' : 'Stop viewing'}
      </button>
    </div>
  );
}

/** For layouts that do not already hold the session. */
export function ImpersonationBannerFromAuth() {
  const { session } = useAuth();
  return <ImpersonationBanner session={session} />;
}
