import type { AudioDevice, AudioDevices } from 'spreix-recorder';

export const AUTO = 'auto';

export interface ResolvedChoice {
  /** What to pass to startRecording ('auto' or a connected device id). */
  id: string;
  /** Set when the remembered device is not connected, so the person is told why we are using Automatic. */
  missingName?: string;
}

/** A remembered device that is gone is NOT silently replaced: the caller shows `missingName`. */
export function resolveChoice(saved: string | null, devices: AudioDevice[]): ResolvedChoice {
  if (!saved || saved === AUTO) return { id: AUTO };
  return devices.some((d) => d.id === saved) ? { id: saved } : { id: AUTO, missingName: saved };
}

export function deviceLabel(d: AudioDevice): string {
  const tags = [d.kind === 'bluetooth' ? 'Bluetooth' : null, d.isDefault ? 'default' : null].filter(Boolean);
  return tags.length ? `${d.name} (${tags.join(', ')})` : d.name;
}

/** Bluetooth headset microphones record at call quality; tell the person before they choose to rely on one. */
export function bluetoothNote(choiceId: string, inputs: AudioDevice[]): string | null {
  const chosen = choiceId === AUTO ? inputs.find((d) => d.kind === 'bluetooth') : inputs.find((d) => d.id === choiceId && d.kind === 'bluetooth');
  return chosen ? `${chosen.name} is a Bluetooth microphone: voices are recorded at lower quality than the built-in microphone.` : null;
}

export const NO_DEVICES: AudioDevices = { inputs: [], outputs: [] };
