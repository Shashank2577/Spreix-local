import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { RecorderCapabilities } from 'spreix-recorder';
import { selectKv } from '@/native/kv';
import { NOTICE_BODY, NOTICE_CHECKBOX, NOTICE_TITLE } from '@/native/recorder/consent';
import { RecorderError } from '@/native/recorder/controller';
import { useRecorderServices, useRecorderState, type RecorderServices } from '@/native/recorder/RecorderProvider';
import { DevicePicker, type DeviceSelection } from '@/app-shell/record/DevicePicker';
import { UploadsList } from '@/app-shell/record/UploadsList';
import { formatClock } from '@/app-shell/record/entry-status';

const card = { padding: 16, borderRadius: 14, background: 'var(--surface-1)', border: '1px solid var(--line)' } as const;
const primary = { width: '100%', padding: '14px 16px', borderRadius: 12, background: 'var(--accent)', color: 'var(--on-accent)', fontWeight: 600, fontSize: 16 } as const;

const INTERRUPTION_COPY = {
  call: 'Paused: you are on a call.',
  audio_focus: 'Paused: another app or a call is using the microphone.',
  system: 'Paused by the system.',
} as const;

export function RecordScreen() {
  const services = useRecorderServices();
  return (
    <main className="v2-scope v2-fonts" style={{ minHeight: '100vh', padding: 'max(16px, env(safe-area-inset-top)) 16px 96px', maxWidth: 560, margin: '0 auto' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <h1 style={{ fontFamily: 'var(--font-v2-serif)', fontSize: 28, fontWeight: 600 }}>Record</h1>
        <Link to="/v2/home" style={{ color: 'var(--ink-2)', fontSize: 14 }}>Close</Link>
      </header>
      {services ? <Recorder services={services} /> : (
        <p style={card}>Recording is available in the Spreix apps for phone and desktop. Open Spreix on your phone to record a conversation.</p>
      )}
    </main>
  );
}

function Recorder({ services }: { services: RecorderServices }) {
  const { controller } = services;
  const state = useRecorderState(controller);
  const [caps, setCaps] = useState<RecorderCapabilities | null>(null);
  const [capsError, setCapsError] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [title, setTitle] = useState('');
  const [startError, setStartError] = useState<RecorderError | null>(null);
  const kv = useMemo(() => selectKv(), []);
  const [selection, setSelection] = useState<DeviceSelection>({ inputDeviceId: 'auto', outputDeviceId: 'auto' });

  useEffect(() => {
    controller.capabilities().then(setCaps, (e) => setCapsError(e instanceof Error ? e.message : String(e)));
  }, [controller]);

  const start = async () => {
    setStartError(null);
    try {
      await controller.start({ consentAcknowledged: acknowledged, title, inputDeviceId: selection.inputDeviceId, outputDeviceId: selection.outputDeviceId });
      setTitle('');
    } catch (e) {
      setStartError(e instanceof RecorderError ? e : new RecorderError(e instanceof Error ? e.message : String(e), 'UNKNOWN'));
    }
  };
  const stop = async () => {
    try {
      await controller.stop();
      setAcknowledged(false); // every recording needs its own acknowledgement
    } catch {
      /* the controller state carries the error and the entry (if any) is in the list */
    }
  };

  const recording = state.phase === 'recording' || state.phase === 'interrupted';
  const unsupported = capsError ?? (caps && (caps.isStub ? 'Recording is not available in this build yet: audio capture has not been implemented on this platform.' : caps.modes.length === 0 ? 'This device cannot record.' : null));

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {unsupported && <p role="alert" style={{ ...card, color: 'var(--danger)' }}>{unsupported}</p>}

      {!unsupported && !recording && state.phase !== 'stopping' && (
        <section style={card} aria-label="Recording notice">
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>{NOTICE_TITLE}</h2>
          <p style={{ marginTop: 6, fontSize: 14, color: 'var(--ink-2)' }}>{NOTICE_BODY}</p>
          <label style={{ marginTop: 12, display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14 }}>
            <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} style={{ marginTop: 3 }} />
            <span>{NOTICE_CHECKBOX}</span>
          </label>
          <div style={{ marginTop: 12 }}>
            <DevicePicker controller={controller} kv={kv} devicesVersion={state.devicesVersion} onChange={setSelection} />
          </div>
          <input
            aria-label="Title (optional)"
            placeholder="Title (optional)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            style={{ marginTop: 12, width: '100%', padding: 10, borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface-0)' }}
          />
          <button type="button" onClick={start} disabled={!acknowledged || state.phase === 'starting'} style={{ ...primary, marginTop: 12, opacity: acknowledged ? 1 : 0.5 }}>
            {state.phase === 'starting' ? 'Starting…' : 'Start recording'}
          </button>
        </section>
      )}

      {(startError || state.error) && !recording && (
        <p role="alert" style={{ ...card, color: 'var(--danger)' }}>
          {(startError ?? state.error)!.message}
          {startError?.code === 'PERMISSION_DENIED' && ' Allow microphone access for Spreix in your device settings, then try again.'}
        </p>
      )}

      {recording && (
        <section style={{ ...card, textAlign: 'center' }} aria-label="Recording in progress">
          <p aria-live="polite" style={{ fontSize: 14, color: state.phase === 'interrupted' ? 'var(--warn)' : 'var(--live)', fontWeight: 600 }}>
            {state.phase === 'interrupted' ? INTERRUPTION_COPY[state.interruption ?? 'system'] : 'Recording'}
          </p>
          {state.phase === 'interrupted' && <p style={{ fontSize: 12, color: 'var(--ink-2)' }}>Audio during the pause is not recorded. Recording resumes automatically.</p>}
          {state.input && <p style={{ fontSize: 12, color: 'var(--ink-2)' }}>Microphone: {state.input.name}</p>}
          {state.output && <p style={{ fontSize: 12, color: 'var(--ink-2)' }}>Capturing audio from: {state.output.name}</p>}
          {state.outputNotice && <p role="status" style={{ fontSize: 13, color: 'var(--warn)', fontWeight: 600 }}>{state.outputNotice}</p>}
          {state.inputNotice && <p role="status" style={{ fontSize: 13, color: 'var(--warn)', fontWeight: 600 }}>{state.inputNotice}</p>}
          <p style={{ fontFamily: 'var(--font-v2-mono)', fontSize: 44, margin: '12px 0' }} aria-label="Elapsed time">{formatClock(state.elapsedMs)}</p>
          <div role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={1} aria-valuenow={state.level} style={{ height: 8, borderRadius: 4, background: 'var(--surface-3)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${Math.round(Math.min(1, state.level * 3) * 100)}%`, background: 'var(--accent)', transition: 'width 120ms' }} />
          </div>
          <button type="button" onClick={stop} style={{ ...primary, marginTop: 16, background: 'var(--live)' }}>Stop and save</button>
        </section>
      )}

      {state.phase === 'stopping' && <p style={card} role="status">Saving your recording…</p>}

      <section>
        <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>On this device</h2>
        <UploadsList services={services} />
      </section>
    </div>
  );
}
