import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { recordingIdFromPath } from '@/app-shell/speakers/RecordingSpeakers';
import { getNotesSync } from '@/native/notes';
import type { NotesSync, NotesStatus } from '@/native/notes/sync';

const STATUS_TEXT: Record<NotesStatus, string> = {
  synced: 'Saved', saving: 'Saving…', not_synced: 'Not synced yet', conflict: 'Needs your decision', error: 'Cannot sync',
};
const STATUS_COLOR: Record<NotesStatus, string> = {
  synced: 'var(--positive)', saving: 'var(--info)', not_synced: 'var(--warn)', conflict: 'var(--danger)', error: 'var(--danger)',
};
const button = { padding: '6px 12px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface-1)', color: 'var(--ink-1)', fontSize: 13 } as const;

/** Typed notes for the recording on screen. Works offline; edits sync when the network is back. */
export function RecordingNotes({ sync = getNotesSync() }: { sync?: NotesSync }) {
  const { pathname } = useLocation();
  const recordingId = recordingIdFromPath(pathname);
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [recordingId]);

  // Unsent notes go out as soon as the network or the app comes back.
  useEffect(() => {
    const resume = () => { if (document.visibilityState !== 'hidden') void sync.pushAll(); };
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    return () => { window.removeEventListener('online', resume); document.removeEventListener('visibilitychange', resume); };
  }, [sync]);

  if (!recordingId) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} style={{ pointerEvents: 'auto', height: 44, padding: '0 16px', borderRadius: 22, border: '1px solid var(--line)', background: 'var(--surface-1)', color: 'var(--ink-1)', fontWeight: 600, boxShadow: '0 4px 14px rgba(0,0,0,0.15)' }}>
        Notes
      </button>
      {open && <NotesSheet key={recordingId} recordingId={recordingId} sync={sync} onClose={() => setOpen(false)} />}
    </>
  );
}

function NotesSheet({ recordingId, sync, onClose }: { recordingId: string; sync: NotesSync; onClose: () => void }) {
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const snap = useSyncExternalStore((l) => sync.subscribe(recordingId, l), () => sync.getSnapshot(recordingId));

  useEffect(() => {
    setLoadError(null);
    sync.open(recordingId).catch((e) => setLoadError(e instanceof Error ? e.message : String(e)));
  }, [sync, recordingId, attempt]);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const guard = (fn: () => Promise<unknown>) => { setActionError(null); fn().catch((e) => setActionError(e instanceof Error ? e.message : String(e))); };

  return createPortal(
    <div className="v2-scope v2-fonts" role="dialog" aria-modal="true" aria-label="Notes" style={{ fontFamily: 'var(--font-v2-sans)', color: 'var(--ink-1)', position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'flex-end' }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ width: '100%', maxHeight: '90vh', overflow: 'auto', background: 'var(--surface-0, white)', borderRadius: '16px 16px 0 0', padding: 16, paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>Notes</h2>
          <button ref={closeRef} type="button" onClick={onClose} style={{ padding: '6px 12px' }}>Done</button>
        </div>
        {loadError && (
          <div role="alert" style={{ color: 'var(--danger)', fontSize: 14 }}>
            <p>Could not load notes: {loadError}</p>
            <button type="button" style={button} onClick={() => setAttempt((a) => a + 1)}>Try again</button>
          </div>
        )}
        {!loadError && !snap && <p role="status" style={{ color: 'var(--ink-3)', fontSize: 14 }}>Loading notes…</p>}
        {snap && (
          <>
            <p role="status" aria-live="polite" style={{ fontSize: 13, color: STATUS_COLOR[snap.status], marginBottom: 6 }}>
              {STATUS_TEXT[snap.status]}{snap.detail && snap.status !== 'saving' && snap.status !== 'conflict' ? ` · ${snap.detail}` : ''}
            </p>
            {actionError && <p role="alert" style={{ fontSize: 13, color: 'var(--danger)' }}>{actionError}</p>}
            {snap.status === 'conflict' && snap.server ? (
              <div style={{ display: 'grid', gap: 10 }}>
                <p style={{ fontSize: 14 }}>These notes were changed somewhere else while you were editing. Nothing has been lost; choose what to keep.</p>
                <Version title="Your version (this device)" text={snap.markdown} />
                <Version title="The other version" text={snap.server.markdown} />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button type="button" style={button} onClick={() => guard(() => sync.resolve(recordingId, 'mine'))}>Keep mine</button>
                  <button type="button" style={button} onClick={() => guard(() => sync.resolve(recordingId, 'theirs'))}>Use the other version</button>
                  <button type="button" style={button} onClick={() => guard(() => sync.resolve(recordingId, { merged: `${snap.markdown}\n\n---\n\n${snap.server!.markdown}` }))}>Keep both</button>
                </div>
              </div>
            ) : (
              <>
                <textarea
                  aria-label="Meeting notes"
                  value={snap.markdown}
                  onChange={(e) => guard(() => sync.edit(recordingId, e.target.value))}
                  placeholder="Type your notes. Markdown works."
                  style={{ width: '100%', minHeight: 240, padding: 10, borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface-1)', color: 'var(--ink-1)', fontSize: 15, lineHeight: 1.5, fontFamily: 'inherit' }}
                />
                {snap.status === 'not_synced' && (
                  <button type="button" style={{ ...button, marginTop: 8 }} onClick={() => guard(() => sync.push(recordingId))}>Retry now</button>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

function Version({ title, text }: { title: string; text: string }) {
  return (
    <section aria-label={title}>
      <h3 style={{ fontSize: 13, margin: '0 0 4px', color: 'var(--ink-2)' }}>{title}</h3>
      <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: 0, padding: 10, borderRadius: 8, background: 'var(--surface-1)', border: '1px solid var(--line)', fontSize: 14, maxHeight: 180, overflow: 'auto' }}>{text || '(empty)'}</pre>
    </section>
  );
}
