import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { matchPath, useLocation } from 'react-router-dom';
import { SpeakerMapper } from '@/shared/speaker-mapper/SpeakerMapper';
import { speakersApi } from '@/native/speakers-api';

/** The recording id when the current route is a recording's detail page, else null. */
export function recordingIdFromPath(pathname: string): string | null {
  return matchPath({ path: '/v2/recordings/:id', end: true }, pathname)?.params.id ?? null;
}

/**
 * "Name speakers" on a recording's page. It lives beside the ported page (no edits to ported files); after a change it
 * asks the layout to remount the page so names, talk time and the transcript read the new mapping.
 */
export function RecordingSpeakers({ onChanged }: { onChanged: () => void }) {
  const { pathname } = useLocation();
  const recordingId = recordingIdFromPath(pathname);
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [recordingId]);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const load = useCallback(() => speakersApi.load(recordingId!), [recordingId]);
  const map = useCallback((speakerId: string, action: Parameters<typeof speakersApi.map>[2]) => speakersApi.map(recordingId!, speakerId, action), [recordingId]);

  if (!recordingId) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} style={{ pointerEvents: 'auto', height: 44, padding: '0 16px', borderRadius: 22, border: '1px solid var(--line)', background: 'var(--surface-1)', color: 'var(--ink-1)', fontWeight: 600, boxShadow: '0 4px 14px rgba(0,0,0,0.15)' }}>
        Name speakers
      </button>
      {open && createPortal(
        <div className="v2-scope v2-fonts" role="dialog" aria-modal="true" aria-label="Name speakers" style={{ fontFamily: 'var(--font-v2-sans)', color: 'var(--ink-1)', position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'flex-end' }} onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div style={{ width: '100%', maxHeight: '85vh', overflow: 'auto', background: 'var(--surface-0, white)', borderRadius: '16px 16px 0 0', padding: 16, paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 style={{ fontSize: 18, margin: 0 }}>Name speakers</h2>
              <button ref={closeRef} type="button" onClick={() => setOpen(false)} style={{ padding: '6px 12px' }}>Done</button>
            </div>
            <SpeakerMapper load={load} map={map} onChanged={onChanged} />
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
