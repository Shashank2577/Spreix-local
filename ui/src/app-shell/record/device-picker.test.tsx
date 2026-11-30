import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioDevice, AudioDevices } from 'spreix-recorder';
import { createMemoryKv, type KeyValueStore } from '@/native/kv';
import type { RecorderController } from '@/native/recorder/controller';
import { DevicePicker } from '@/app-shell/record/DevicePicker';
import { bluetoothNote, deviceLabel, resolveChoice } from '@/app-shell/record/device-choice';

const dev = (id: string, name: string, kind: AudioDevice['kind'] = 'built_in', isDefault = false): AudioDevice => ({ id, name, kind, isDefault });
const BUILTIN = dev('mic-1', 'Phone microphone', 'built_in', true);
const BUDS = dev('bt-1', 'Galaxy Buds2 Pro', 'bluetooth');
const SPEAKERS = dev('out-1', 'MacBook Pro Speakers', 'built_in', true);
const AIRPODS_OUT = dev('out-2', 'AirPods', 'bluetooth');

let kv: KeyValueStore;
let devices: AudioDevices;
let controller: { listDevices: ReturnType<typeof vi.fn> };
beforeEach(() => { kv = createMemoryKv(); devices = { inputs: [BUILTIN, BUDS], outputs: [] }; controller = { listDevices: vi.fn(async () => devices) }; });
const mount = (onChange = vi.fn(), version = 0) => render(<DevicePicker controller={controller as unknown as RecorderController} kv={kv} devicesVersion={version} onChange={onChange} />);

describe('device-choice helpers', () => {
  it('resolveChoice keeps a connected device, defaults to auto, and reports a missing one instead of hiding it', () => {
    expect(resolveChoice(null, [BUDS])).toEqual({ id: 'auto' });
    expect(resolveChoice('auto', [BUDS])).toEqual({ id: 'auto' });
    expect(resolveChoice('bt-1', [BUDS])).toEqual({ id: 'bt-1' });
    expect(resolveChoice('gone', [BUDS])).toEqual({ id: 'auto', missingName: 'gone' });
  });
  it('labels devices with kind and default', () => {
    expect(deviceLabel(BUILTIN)).toBe('Phone microphone (default)');
    expect(deviceLabel(BUDS)).toBe('Galaxy Buds2 Pro (Bluetooth)');
    expect(deviceLabel(dev('u', 'USB Mic', 'usb'))).toBe('USB Mic');
  });
  it('warns about Bluetooth quality only when a Bluetooth mic would actually be used', () => {
    expect(bluetoothNote('auto', [BUILTIN])).toBeNull();
    expect(bluetoothNote('auto', [BUILTIN, BUDS])).toMatch(/Galaxy Buds2 Pro is a Bluetooth microphone/);
    expect(bluetoothNote('mic-1', [BUILTIN, BUDS])).toBeNull();
    expect(bluetoothNote('bt-1', [BUILTIN, BUDS])).toMatch(/lower quality/);
  });
});

describe('DevicePicker', () => {
  it('offers Automatic plus each microphone, defaults to Automatic and reports the selection', async () => {
    const onChange = vi.fn();
    mount(onChange);
    const select = await screen.findByLabelText('Microphone');
    expect([...(select as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(['Automatic (headset if connected)', 'Phone microphone (default)', 'Galaxy Buds2 Pro (Bluetooth)']);
    expect((select as HTMLSelectElement).value).toBe('auto');
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ inputDeviceId: 'auto', outputDeviceId: 'auto' }));
  });

  it('remembers a choice and restores it next time', async () => {
    const onChange = vi.fn();
    const first = mount(onChange);
    fireEvent.change(await screen.findByLabelText('Microphone'), { target: { value: 'bt-1' } });
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ inputDeviceId: 'bt-1', outputDeviceId: 'auto' }));
    expect(await kv.get('spreix.pref.input')).toBe('bt-1');
    first.unmount();
    mount(onChange);
    await waitFor(() => expect((screen.getByLabelText('Microphone') as HTMLSelectElement).value).toBe('bt-1'));
  });

  it('says so when the remembered microphone is not connected, and records with Automatic', async () => {
    await kv.set('spreix.pref.input', 'unplugged-mic');
    const onChange = vi.fn();
    mount(onChange);
    expect(await screen.findByText('The microphone you chose last time is not connected. Using Automatic.')).toBeInTheDocument();
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ inputDeviceId: 'auto', outputDeviceId: 'auto' }));
  });

  it('shows the Bluetooth quality note for a Bluetooth choice', async () => {
    mount();
    fireEvent.change(await screen.findByLabelText('Microphone'), { target: { value: 'bt-1' } });
    expect(await screen.findByText(/Bluetooth microphone: voices are recorded at lower quality/)).toBeInTheDocument();
  });

  it('shows the speaker picker only when the platform offers outputs (desktop)', async () => {
    mount();
    await screen.findByLabelText('Microphone');
    expect(screen.queryByLabelText('Speaker')).toBeNull();
    devices = { inputs: [BUILTIN], outputs: [SPEAKERS, AIRPODS_OUT] };
    const onChange = vi.fn();
    mount(onChange);
    const speaker = await screen.findByLabelText('Speaker');
    fireEvent.change(speaker, { target: { value: 'out-2' } });
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ inputDeviceId: 'auto', outputDeviceId: 'out-2' }));
  });

  it('refreshes the list when devices change', async () => {
    const view = mount(vi.fn(), 0);
    await screen.findByLabelText('Microphone');
    devices = { inputs: [BUILTIN], outputs: [] };
    view.rerender(<DevicePicker controller={controller as unknown as RecorderController} kv={kv} devicesVersion={1} onChange={vi.fn()} />);
    await waitFor(() => expect([...(screen.getByLabelText('Microphone') as HTMLSelectElement).options]).toHaveLength(2));
    expect(controller.listDevices).toHaveBeenCalledTimes(2);
  });

  it('explains a Bluetooth microphone that is hidden because the permission is missing', async () => {
    devices = { inputs: [BUILTIN], outputs: [], bluetoothPermission: 'denied', notice: 'A Bluetooth microphone is connected but Spreix may not use it yet.' };
    mount();
    const note = await screen.findByText(/A Bluetooth microphone is connected but Spreix may not use it yet\./);
    expect(note).toHaveTextContent('Allow “Nearby devices” for Spreix in your device settings to use a Bluetooth microphone.');
  });

  it('shows a real error when the device list cannot be read, instead of an empty picker', async () => {
    controller.listDevices.mockRejectedValue(new Error('Bluetooth permission denied'));
    mount();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not list your audio devices (Bluetooth permission denied). Recording will use the automatic choice.');
    expect(screen.queryByLabelText('Microphone')).toBeNull();
  });

  it('tells the person when their choice could not be saved', async () => {
    kv = { ...createMemoryKv(), set: async () => { throw new Error('disk full'); } };
    mount();
    fireEvent.change(await screen.findByLabelText('Microphone'), { target: { value: 'mic-1' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not remember your choice: disk full');
  });
});
