/**
 * Phase-1 spike page (route: #/spike/recorder). Not product UI: it exists so the
 * recorder plugin can be exercised on a real phone / desktop shell before any real
 * recording UX is built. It shows exactly what the plugin reports, including whether
 * the implementation is a stub.
 */
import { useEffect, useRef, useState } from 'react';
import { SpreixRecorder, type CaptureMode, type RecorderCapabilities } from 'spreix-recorder';
import { getRuntime } from '@/native/runtime';

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function SpikeRecorder() {
  const [caps, setCaps] = useState<RecorderCapabilities | null>(null);
  const [mode, setMode] = useState<CaptureMode>('in_person');
  const [consent, setConsent] = useState(false);
  const [recording, setRecording] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const logRef = useRef(setLog);
  logRef.current = setLog;
  const add = (line: string) => logRef.current((l) => [...l.slice(-49), `${new Date().toISOString().slice(11, 23)} ${line}`]);

  useEffect(() => {
    SpreixRecorder.getCapabilities().then(setCaps, (e) => add(`getCapabilities FAILED: ${errorText(e)}`));
    const handle = SpreixRecorder.addListener('recorderEvent', (event) => {
      if (event.type === 'level') return; // too chatty for the log; shown via count below
      add(`event: ${JSON.stringify(event)}`);
      if (event.type === 'failed') setRecording(false);
    });
    return () => void handle.then((h) => h.remove());
  }, []);

  const start = async () => {
    try {
      await SpreixRecorder.startRecording({ mode, consentAcknowledged: true });
      setRecording(true);
    } catch (e) {
      add(`start FAILED: ${errorText(e)}`);
    }
  };
  const stop = async () => {
    try {
      add(`stopped: ${JSON.stringify(await SpreixRecorder.stopRecording())}`);
    } catch (e) {
      add(`stop FAILED: ${errorText(e)}`);
    } finally {
      setRecording(false);
    }
  };

  return (
    <main style={{ padding: 16, fontFamily: 'system-ui', maxWidth: 560 }}>
      <h1 style={{ fontSize: 18, fontWeight: 600 }}>Recorder spike</h1>
      <p data-testid="runtime">runtime: {getRuntime()}</p>
      <p data-testid="caps">
        capabilities: {caps ? `${caps.modes.join(', ') || 'none'}${caps.isStub ? ' (STUB: records no audio)' : ''}` : '…'}
      </p>
      <label style={{ display: 'block', marginTop: 12 }}>
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I have told everyone present that
        this conversation is being recorded.
      </label>
      <select value={mode} onChange={(e) => setMode(e.target.value as CaptureMode)} style={{ marginTop: 12 }}>
        <option value="in_person">in_person</option>
        <option value="system_audio_and_mic">system_audio_and_mic</option>
      </select>
      <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
        <button data-testid="start" disabled={!consent || recording} onClick={start}>Start</button>
        <button data-testid="stop" disabled={!recording} onClick={stop}>Stop</button>
      </div>
      <pre data-testid="log" style={{ marginTop: 12, fontSize: 12, whiteSpace: 'pre-wrap' }}>{log.join('\n')}</pre>
    </main>
  );
}
