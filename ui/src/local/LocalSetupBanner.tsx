import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/http';

type Setup = { phase: 'checking' | 'downloading' | 'ready' | 'error'; fraction: number; message?: string; notesDownloading?: boolean; notesFraction?: number; notesError?: string };

/**
 * While the AI models for this computer download (the first start, once), a strip at the top says how far it is.
 * Recording works as soon as the speech model is in; notes wait for the notes model.
 */
export function LocalSetupBanner() {
  const [s, setS] = useState<Setup | null>(null);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try { const r = await apiFetch('/api/local/setup'); if (r.ok) { const j = await r.json(); if (live) setS(j.data); if (j.data?.phase === 'ready' && !j.data.notesDownloading) return; } } catch { /* try again */ }
      if (live) timer = setTimeout(tick, 2000);
    };
    void tick();
    return () => { live = false; clearTimeout(timer); };
  }, []);
  if (!s || (s.phase === 'ready' && !s.notesDownloading && !s.notesError)) return null;
  const speech = s.phase !== 'ready';
  const fraction = speech ? s.fraction : s.notesFraction ?? 0;
  const text = s.phase === 'error' ? `Setup stopped: ${s.message ?? 'try again'}`
    : s.notesError ? `The notes model couldn't download: ${s.notesError}`
    : speech ? 'Setting up speech recognition on this computer…' : 'Downloading the notes model. You can record already; notes follow once it is in.';
  return (
    <div data-testid="local-setup" role="status" className="sticky top-0 z-[60] border-b border-[var(--line)] bg-[var(--surface-1)] px-4 py-2 text-[12px] text-[var(--ink-2)]">
      <div className="mx-auto flex max-w-5xl items-center gap-3">
        <span className="min-w-0 flex-1 truncate">{text}</span>
        {s.phase !== 'error' && !s.notesError && <>
          <span className="h-1.5 w-40 overflow-hidden rounded-full bg-[var(--line)]"><span className="block h-full bg-[var(--accent)]" style={{ width: `${Math.round(fraction * 100)}%` }} /></span>
          <span className="w-9 text-right tabular-nums">{Math.round(fraction * 100)}%</span>
        </>}
      </div>
    </div>
  );
}
