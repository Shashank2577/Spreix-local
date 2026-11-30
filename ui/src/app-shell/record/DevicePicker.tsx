import { useEffect, useState } from 'react';
import type { AudioDevices } from 'spreix-recorder';
import type { RecorderController } from '@/native/recorder/controller';
import type { KeyValueStore } from '@/native/kv';
import { AUTO, NO_DEVICES, bluetoothNote, deviceLabel, resolveChoice } from '@/app-shell/record/device-choice';

const KEY_INPUT = 'spreix.pref.input';
const KEY_OUTPUT = 'spreix.pref.output';
const select = { width: '100%', marginTop: 4, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface-1)', color: 'var(--ink-1)', fontSize: 14 } as const;

export interface DeviceSelection { inputDeviceId: string; outputDeviceId: string }

/**
 * Which microphone (and, on desktop, which speaker's audio) to record. Automatic follows the system: a connected headset
 * microphone if there is one. The choice is remembered; a remembered device that is not connected is called out, not hidden.
 */
export function DevicePicker({ controller, kv, devicesVersion, onChange }: { controller: RecorderController; kv: KeyValueStore; devicesVersion: number; onChange: (s: DeviceSelection) => void }) {
  const [devices, setDevices] = useState<AudioDevices>(NO_DEVICES);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ input: string | null; output: string | null } | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([kv.get(KEY_INPUT), kv.get(KEY_OUTPUT)]).then(([input, output]) => alive && setSaved({ input, output }), () => alive && setSaved({ input: null, output: null }));
    return () => { alive = false; };
  }, [kv]);

  useEffect(() => {
    let alive = true;
    controller.listDevices().then(
      (d) => { if (alive) { setDevices(d); setError(null); } },
      (e) => { if (alive) setError(e instanceof Error ? e.message : String(e)); },
    );
    return () => { alive = false; };
  }, [controller, devicesVersion]);

  const input = resolveChoice(saved?.input ?? null, devices.inputs);
  const output = resolveChoice(saved?.output ?? null, devices.outputs);
  useEffect(() => { if (saved) onChange({ inputDeviceId: input.id, outputDeviceId: output.id }); }, [saved, input.id, output.id, onChange]);

  const choose = (key: 'input' | 'output', value: string) => {
    setSaved((s) => ({ input: s?.input ?? null, output: s?.output ?? null, [key]: value }));
    kv.set(key === 'input' ? KEY_INPUT : KEY_OUTPUT, value).catch((e) => setError(`Could not remember your choice: ${e instanceof Error ? e.message : String(e)}`));
  };

  if (!saved) return null;
  const note = bluetoothNote(input.id, devices.inputs);
  return (
    <section aria-label="Audio devices" style={{ display: 'grid', gap: 10 }}>
      {error && <p role="alert" style={{ color: 'var(--danger)', fontSize: 13 }}>Could not list your audio devices ({error}). Recording will use the automatic choice.</p>}
      {devices.notice && <p role="status" style={{ fontSize: 12, color: 'var(--warn)' }}>{devices.notice}{devices.bluetoothPermission === 'denied' && ' Allow “Nearby devices” for Spreix in your device settings to use a Bluetooth microphone.'}</p>}
      {devices.inputs.length > 0 && (
        <label style={{ fontSize: 13, color: 'var(--ink-2)' }}>
          Microphone
          <select aria-label="Microphone" value={input.id} onChange={(e) => choose('input', e.target.value)} style={select}>
            <option value={AUTO}>Automatic (headset if connected)</option>
            {devices.inputs.map((d) => <option key={d.id} value={d.id}>{deviceLabel(d)}</option>)}
          </select>
        </label>
      )}
      {input.missingName && <p role="status" style={{ fontSize: 12, color: 'var(--warn)' }}>The microphone you chose last time is not connected. Using Automatic.</p>}
      {note && <p role="status" style={{ fontSize: 12, color: 'var(--ink-2)' }}>{note}</p>}
      {devices.outputs.length > 0 && (
        <label style={{ fontSize: 13, color: 'var(--ink-2)' }}>
          Speaker (the audio to capture)
          <select aria-label="Speaker" value={output.id} onChange={(e) => choose('output', e.target.value)} style={select}>
            <option value={AUTO}>System default</option>
            {devices.outputs.map((d) => <option key={d.id} value={d.id}>{deviceLabel(d)}</option>)}
          </select>
        </label>
      )}
      {output.missingName && <p role="status" style={{ fontSize: 12, color: 'var(--warn)' }}>The speaker you chose last time is not connected. Using the system default.</p>}
    </section>
  );
}
