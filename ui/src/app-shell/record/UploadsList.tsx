import { useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { ATTESTATION_MESSAGE } from '@/native/recorder/consent';
import { useQueueEntries, type RecorderServices } from '@/native/recorder/RecorderProvider';
import { spreixOpen } from '@/native/web-links';
import { describeEntry, formatClock, type Tone } from '@/app-shell/record/entry-status';

const TONE_COLOR: Record<Tone, string> = {
  live: 'var(--live)', active: 'var(--info)', ok: 'var(--positive)', muted: 'var(--ink-3)', warn: 'var(--warn)', error: 'var(--danger)',
};

const buttonStyle = { padding: '6px 12px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface-1)', color: 'var(--ink-1)', fontSize: 13 } as const;

/** Every recording on this device and where it is: saved, uploading, retrying, needs attention, or uploaded. */
export function UploadsList({ services }: { services: RecorderServices }) {
  const { entries, corruptKeys } = useQueueEntries(services.queue);
  // Re-render on progress ticks.
  useSyncExternalStore(services.progress.subscribe, () => entries.map((e) => services.progress.get(e.clientRecordingId)?.uploadedBytes ?? 0).join(','));
  const [confirming, setConfirming] = useState<string | null>(null);
  const [problem, setProblem] = useState<Record<string, string>>({});

  const run = async (id: string, action: () => Promise<unknown>) => {
    setProblem((p) => ({ ...p, [id]: '' }));
    try {
      await action();
    } catch (e) {
      setProblem((p) => ({ ...p, [id]: e instanceof Error ? e.message : String(e) }));
    }
  };

  if (entries.length === 0 && corruptKeys.length === 0) {
    return <p style={{ color: 'var(--ink-3)', fontSize: 14 }}>Recordings you make appear here until they are safely uploaded.</p>;
  }

  return (
    <section aria-label="Recordings on this device" style={{ display: 'grid', gap: 10 }}>
      {corruptKeys.length > 0 && (
        <p role="alert" style={{ color: 'var(--danger)', fontSize: 13 }}>
          {corruptKeys.length} saved item{corruptKeys.length === 1 ? '' : 's'} could not be read and {corruptKeys.length === 1 ? 'was' : 'were'} left untouched. Contact support before reinstalling the app.
        </p>
      )}
      {entries.map((entry) => {
        const status = describeEntry(entry, services.progress.get(entry.clientRecordingId));
        const id = entry.clientRecordingId;
        return (
          <article key={id} aria-label={entry.title} style={{ padding: 12, borderRadius: 12, background: 'var(--surface-1)', border: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <strong style={{ fontSize: 14 }}>{entry.title}</strong>
              {entry.durationMs !== undefined && <span style={{ color: 'var(--ink-3)', fontSize: 13 }}>{formatClock(entry.durationMs)}</span>}
            </div>
            <p style={{ marginTop: 4, fontSize: 13, color: TONE_COLOR[status.tone] }} role={status.tone === 'error' ? 'alert' : undefined}>{status.label}</p>
            {status.detail && <p style={{ marginTop: 2, fontSize: 12, color: 'var(--ink-2)' }}>{status.detail}</p>}
            {entry.recovered && <p style={{ marginTop: 2, fontSize: 12, color: 'var(--ink-2)' }}>Recovered after the app stopped unexpectedly. The last few seconds may be missing.</p>}
            {problem[id] && <p role="alert" style={{ marginTop: 4, fontSize: 12, color: 'var(--danger)' }}>{problem[id]}</p>}
            {status.actions.includes('attest') && <p style={{ marginTop: 6, fontSize: 12, color: 'var(--ink-2)' }}>“{ATTESTATION_MESSAGE}”</p>}
            <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {status.actions.includes('open') && entry.serverId && <Link to={`/v2/recordings/${entry.serverId}`} style={buttonStyle}>Open recording</Link>}
              {status.actions.includes('retry') && <button type="button" style={buttonStyle} onClick={() => run(id, () => services.engine.retry(id))}>Retry now</button>}
              {status.actions.includes('attest') && <button type="button" style={buttonStyle} onClick={() => run(id, () => services.controller.attestConsent(id))}>I confirm everyone was told</button>}
              {status.actions.includes('upgrade') && entry.error?.upgradeUrl && <button type="button" style={buttonStyle} onClick={() => spreixOpen(entry.error!.upgradeUrl)}>See plans</button>}
              {status.actions.includes('discard') &&
                (confirming === id ? (
                  <>
                    <button type="button" style={{ ...buttonStyle, color: 'var(--danger)' }} onClick={() => { setConfirming(null); void run(id, () => services.engine.discard(id)); }}>Delete this recording</button>
                    <button type="button" style={buttonStyle} onClick={() => setConfirming(null)}>Keep it</button>
                  </>
                ) : (
                  <button type="button" style={buttonStyle} onClick={() => setConfirming(id)}>Discard…</button>
                ))}
            </div>
          </article>
        );
      })}
    </section>
  );
}
