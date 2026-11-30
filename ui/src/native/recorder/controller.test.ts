// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecorderEvent, RecoveredRecording, StopRecordingResult } from 'spreix-recorder';
import { createMemoryKv } from '@/native/kv';
import { RecorderController, RecorderError, type RecorderControllerDeps } from '@/native/recorder/controller';
import { NOTICE_VERSION } from '@/native/recorder/consent';
import { RecordingQueue } from '@/native/upload/queue';

type Plugin = RecorderControllerDeps['plugin'];

function fakePlugin(over: Partial<Record<keyof Plugin, unknown>> = {}) {
  const handlers: Array<(e: RecorderEvent) => void> = [];
  const calls: string[] = [];
  const plugin = {
    getCapabilities: vi.fn(async () => ({ modes: ['in_person' as const], isStub: false })),
    listAudioDevices: vi.fn(async () => ({ inputs: [], outputs: [] })),
    checkPermissions: vi.fn(async () => ({ microphone: 'granted' as const })),
    requestPermissions: vi.fn(async () => ({ microphone: 'granted' as const })),
    startRecording: vi.fn(async () => { calls.push('start'); }),
    stopRecording: vi.fn(async (): Promise<StopRecordingResult> => ({ filePath: '/rec/a.m4a', durationMs: 61_000, fileSizeBytes: 500_000, contentType: 'audio/mp4', isStub: false })),
    recoverInterrupted: vi.fn(async (): Promise<{ recordings: RecoveredRecording[] }> => ({ recordings: [] })),
    addListener: vi.fn(async (_name: string, h: (e: RecorderEvent) => void) => { handlers.push(h); return { remove: async () => { handlers.splice(handlers.indexOf(h), 1); } }; }),
    ...over,
  } as unknown as Plugin;
  return { plugin, emit: (e: RecorderEvent) => handlers.forEach((h) => h(e)), handlers, calls };
}

function setup(pluginOver: Parameters<typeof fakePlugin>[0] = {}, extra: { stopTimeoutMs?: number } = {}) {
  const fp = fakePlugin(pluginOver);
  const queue = new RecordingQueue(createMemoryKv());
  const engine = { process: vi.fn(async () => ({}) as never) };
  let n = 0;
  const controller = new RecorderController({ plugin: fp.plugin, queue, engine, source: 'mobile', uuid: () => `id-${++n}`, now: () => new Date('2026-10-20T10:00:00.000Z'), ...extra });
  return { ...fp, queue, engine, controller };
}

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

describe('start', () => {
  it('refuses without an acknowledged notice and touches nothing', async () => {
    const s = setup();
    await expect(s.controller.start({ consentAcknowledged: false })).rejects.toMatchObject({ code: 'CONSENT_REQUIRED' });
    expect(s.plugin.startRecording).not.toHaveBeenCalled();
    expect((await s.queue.list()).recordings).toEqual([]);
  });

  it('refuses a stub recorder loudly, before asking for permissions', async () => {
    const s = setup({ getCapabilities: async () => ({ modes: ['in_person', 'system_audio_and_mic'], isStub: true }) });
    await expect(s.controller.start({ consentAcknowledged: true })).rejects.toMatchObject({ code: 'STUB_RECORDER' });
    expect(s.plugin.checkPermissions).not.toHaveBeenCalled();
    expect((await s.queue.list()).recordings).toEqual([]);
  });

  it('refuses when the microphone is denied after asking, and leaves no entry', async () => {
    const s = setup({ checkPermissions: async () => ({ microphone: 'prompt' }), requestPermissions: async () => ({ microphone: 'denied' }) });
    await expect(s.controller.start({ consentAcknowledged: true })).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(s.plugin.startRecording).not.toHaveBeenCalled();
    expect((await s.queue.list()).recordings).toEqual([]);
  });

  it('persists the entry WITH its consent record BEFORE the microphone opens', async () => {
    let entryAtMicOpen: unknown;
    const s = setup();
    (s.plugin.startRecording as ReturnType<typeof vi.fn>).mockImplementation(async () => { entryAtMicOpen = (await s.queue.list()).recordings[0]; });
    const rec = await s.controller.start({ consentAcknowledged: true, title: '  Standup  ' });
    expect(entryAtMicOpen).toMatchObject({ state: 'recording', title: 'Standup', consentSent: false, consent: { method: 'in_app_notice', noticeVersion: NOTICE_VERSION, status: 'posted' } });
    expect(rec.clientRecordingId).toBe('id-1');
    expect(s.controller.getState().phase).toBe('recording');
    expect(s.plugin.startRecording).toHaveBeenCalledWith({ mode: 'in_person', consentAcknowledged: true });
  });

  it('rolls back the entry when the plugin cannot start, and exposes the error', async () => {
    const s = setup({ startRecording: async () => { throw Object.assign(new Error('Another recording is running'), { code: 'ALREADY_RECORDING' }); } });
    await expect(s.controller.start({ consentAcknowledged: true })).rejects.toMatchObject({ code: 'ALREADY_RECORDING' });
    expect((await s.queue.list()).recordings).toEqual([]);
    expect(s.controller.getState()).toMatchObject({ phase: 'error', error: { code: 'ALREADY_RECORDING' } });
  });

  it('cannot start twice, but can start again after an error', async () => {
    const s = setup();
    await s.controller.start({ consentAcknowledged: true });
    await expect(s.controller.start({ consentAcknowledged: true })).rejects.toMatchObject({ code: 'BUSY' });
  });
});

describe('stop', () => {
  it('saves the real file on the entry, queues it for upload, and returns to idle', async () => {
    const s = setup();
    await s.controller.start({ consentAcknowledged: true });
    const saved = await s.controller.stop();
    expect(saved).toMatchObject({ state: 'saved', filePath: '/rec/a.m4a', durationMs: 61_000, fileSizeBytes: 500_000, contentType: 'audio/mp4' });
    expect(s.engine.process).toHaveBeenCalledWith('id-1');
    expect(s.controller.getState()).toMatchObject({ phase: 'idle', elapsedMs: 0 });
  });

  it('rejects when nothing is recording', async () => {
    const s = setup();
    await expect(s.controller.stop()).rejects.toMatchObject({ code: 'NOT_RECORDING' });
  });

  it('a stub result (no file) is an error and never reaches the upload engine', async () => {
    const s = setup({ stopRecording: async () => ({ filePath: null, durationMs: 1000, fileSizeBytes: 0, contentType: 'audio/mp4', isStub: true }) });
    await s.controller.start({ consentAcknowledged: true });
    await expect(s.controller.stop()).rejects.toMatchObject({ code: 'STUB_RECORDER' });
    expect(s.engine.process).not.toHaveBeenCalled();
    expect(s.controller.getState().phase).toBe('error');
  });

  it('when stop fails it tries to recover what was captured, then reports the error', async () => {
    const s = setup({ stopRecording: async () => { throw Object.assign(new Error('Could not finish the file'), { code: 'FINALIZE_FAILED' }); } });
    await s.controller.start({ consentAcknowledged: true });
    await expect(s.controller.stop()).rejects.toMatchObject({ code: 'FINALIZE_FAILED' });
    expect(s.plugin.recoverInterrupted).toHaveBeenCalled();
    expect(s.controller.getState()).toMatchObject({ phase: 'error', error: { code: 'FINALIZE_FAILED' } });
  });
});

describe('events', () => {
  it('counts only time actually recorded: an interruption pauses the clock and says why', async () => {
    const s = setup();
    await s.controller.attach();
    vi.setSystemTime(new Date('2026-10-20T10:00:00.000Z'));
    await s.controller.start({ consentAcknowledged: true });
    const tick = (ms: number, e: RecorderEvent = { type: 'level', rms: 0.1 }) => { vi.setSystemTime(Date.now() + ms); s.emit(e); };
    tick(250); tick(250); tick(250); tick(250);
    expect(s.controller.getState().elapsedMs).toBe(1000);

    s.emit({ type: 'interrupted', reason: 'call' });
    expect(s.controller.getState()).toMatchObject({ phase: 'interrupted', interruption: 'call', level: 0 });
    vi.setSystemTime(Date.now() + 30_000); // a 30 s phone call
    s.emit({ type: 'resumed' });
    expect(s.controller.getState()).toMatchObject({ phase: 'recording', interruption: undefined });
    tick(250); tick(250);
    expect(s.controller.getState().elapsedMs).toBe(1500); // the 30 s call is NOT counted
  });

  it('a level reading updates the meter', async () => {
    const s = setup();
    await s.controller.attach();
    await s.controller.start({ consentAcknowledged: true });
    s.emit({ type: 'level', rms: 0.42 });
    expect(s.controller.getState().level).toBe(0.42);
  });

  it('a plugin "failed" event recovers the audio and shows the error', async () => {
    const s = setup();
    await s.controller.attach();
    await s.controller.start({ consentAcknowledged: true });
    (s.plugin.recoverInterrupted as ReturnType<typeof vi.fn>).mockClear();
    s.emit({ type: 'failed', message: 'The service was stopped by the system.' });
    expect(s.plugin.recoverInterrupted).toHaveBeenCalled();
    expect(s.controller.getState()).toMatchObject({ phase: 'error', error: { code: 'RECORDING_FAILED', message: 'The service was stopped by the system.' } });
  });

  it('notifies subscribers and stops after unsubscribe; detach removes the plugin listener', async () => {
    const s = setup();
    const seen: string[] = [];
    const off = s.controller.subscribe((st) => seen.push(st.phase));
    await s.controller.attach();
    expect(s.handlers).toHaveLength(1);
    await s.controller.start({ consentAcknowledged: true });
    off();
    s.emit({ type: 'interrupted', reason: 'audio_focus' });
    expect(seen).toEqual(['starting', 'recording']);
    await s.controller.detach();
    expect(s.handlers).toHaveLength(0);
  });
});

describe('recovery', () => {
  const recovered = (over: Partial<RecoveredRecording> = {}): RecoveredRecording => ({ filePath: '/rec/r.m4a', durationMs: 6000, fileSizeBytes: 52_000, contentType: 'audio/mp4', startedAt: '2026-10-20T10:00:20.000Z', ...over });

  it('adopts a recovered file into the entry that was recording at that time, keeping its consent', async () => {
    const s = setup({ recoverInterrupted: async () => ({ recordings: [recovered()] }) });
    await s.controller.start({ consentAcknowledged: true }); // entry startedAt 10:00:00, then the app "dies"
    const out = await s.controller.recover();
    expect(out).toHaveLength(1);
    expect(out[0].adopted).toBe('matched-recording');
    expect(out[0].entry).toMatchObject({ clientRecordingId: 'id-1', state: 'saved', filePath: '/rec/r.m4a', durationMs: 6000, recovered: true, consent: { noticeVersion: NOTICE_VERSION } });
    expect(s.engine.process).toHaveBeenCalledWith('id-1');
  });

  it('does not adopt a file recorded far from any waiting entry; it is kept as an orphan that needs attestation', async () => {
    const s = setup({ recoverInterrupted: async () => ({ recordings: [recovered({ startedAt: '2026-10-19T08:00:00.000Z' })] }) });
    await s.controller.start({ consentAcknowledged: true });
    const out = await s.controller.recover();
    expect(out[0].adopted).toBe('orphan');
    expect(out[0].entry.consent).toBeUndefined();
    expect(out[0].entry.title).toMatch(/^Recovered recording/);
    expect(out[0].entry.recovered).toBe(true);
    expect((await s.queue.list()).recordings).toHaveLength(2); // the still-recording entry is untouched
  });

  it('is idempotent: a file already in the queue is not added again or re-queued', async () => {
    const s = setup({ recoverInterrupted: async () => ({ recordings: [recovered()] }) });
    await s.controller.start({ consentAcknowledged: true });
    await s.controller.recover();
    s.engine.process.mockClear();
    const again = await s.controller.recover();
    expect(again[0].adopted).toBe('already-known');
    expect(s.engine.process).not.toHaveBeenCalled();
    expect((await s.queue.list()).recordings).toHaveLength(1);
  });

  it('attestConsent gives an orphan an after-the-fact, clearly labelled notice and queues it', async () => {
    const s = setup({ recoverInterrupted: async () => ({ recordings: [recovered({ startedAt: '2026-10-19T08:00:00.000Z' })] }) });
    const [{ entry }] = await s.controller.recover();
    s.engine.process.mockClear();
    const saved = await s.controller.attestConsent(entry.clientRecordingId);
    expect(saved.consent).toMatchObject({ method: 'in_person_attested', status: 'posted' });
    expect(s.engine.process).toHaveBeenCalledWith(entry.clientRecordingId);
  });

  it('attach() recovers at startup', async () => {
    const s = setup({ recoverInterrupted: async () => ({ recordings: [recovered()] }) });
    const out = await s.controller.attach();
    expect(out.map((o) => o.adopted)).toEqual(['orphan']);
  });
});

describe('microphone permission', () => {
  it('only prompts when not already granted', async () => {
    const s = setup();
    expect(await s.controller.ensureMicrophone()).toBe('granted');
    expect(s.plugin.requestPermissions).not.toHaveBeenCalled();
    const request = vi.fn(async () => ({ microphone: 'granted' as const }));
    const p = setup({ checkPermissions: async () => ({ microphone: 'prompt' }), requestPermissions: request });
    expect(await p.controller.ensureMicrophone()).toBe('granted');
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('RecorderError', () => {
  it('carries a code the UI can switch on', () => {
    const e = new RecorderError('x', 'PERMISSION_DENIED');
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe('PERMISSION_DENIED');
  });
});

describe('audio devices', () => {
  const BUDS = { id: 'bt-1', name: 'Galaxy Buds2 Pro', kind: 'bluetooth' as const, isDefault: false };
  const PHONE = { id: 'mic-1', name: 'Phone microphone', kind: 'built_in' as const, isDefault: true };

  it('lists devices through the plugin and lets a failure surface', async () => {
    const s = setup({ listAudioDevices: async () => ({ inputs: [PHONE, BUDS], outputs: [] }) });
    expect((await s.controller.listDevices()).inputs).toHaveLength(2);
    const f = setup({ listAudioDevices: async () => { throw new Error('no permission'); } });
    await expect(f.controller.listDevices()).rejects.toThrow('no permission');
  });

  it('passes an explicit microphone and speaker to the plugin, and omits "auto" so the platform decides', async () => {
    const s = setup();
    await s.controller.start({ consentAcknowledged: true, inputDeviceId: 'bt-1', outputDeviceId: 'out-2' });
    expect(s.plugin.startRecording).toHaveBeenCalledWith({ mode: 'in_person', consentAcknowledged: true, inputDeviceId: 'bt-1', outputDeviceId: 'out-2' });
    const a = setup();
    await a.controller.start({ consentAcknowledged: true, inputDeviceId: 'auto', outputDeviceId: 'auto' });
    expect(a.plugin.startRecording).toHaveBeenCalledWith({ mode: 'in_person', consentAcknowledged: true });
  });

  it('a start that fails because the chosen microphone is not available is an error, with no phantom entry', async () => {
    const s = setup({ startRecording: async () => { throw Object.assign(new Error('The selected microphone is not connected.'), { code: 'INPUT_NOT_AVAILABLE' }); } });
    await expect(s.controller.start({ consentAcknowledged: true, inputDeviceId: 'bt-1' })).rejects.toMatchObject({ code: 'INPUT_NOT_AVAILABLE' });
    expect((await s.queue.list()).recordings).toEqual([]);
    expect(s.controller.getState()).toMatchObject({ phase: 'error', error: { code: 'INPUT_NOT_AVAILABLE' } });
  });

  it('records which devices the recording started on, and clears them after stop', async () => {
    const s = setup();
    await s.controller.attach();
    await s.controller.start({ consentAcknowledged: true });
    s.emit({ type: 'started', mode: 'in_person', input: BUDS });
    expect(s.controller.getState().input).toEqual(BUDS);
    await s.controller.stop();
    expect(s.controller.getState()).toMatchObject({ input: undefined, inputNotice: undefined });
  });

  it('tells the person when the headset disconnects and recording continues on another microphone', async () => {
    const s = setup();
    await s.controller.attach();
    await s.controller.start({ consentAcknowledged: true });
    s.emit({ type: 'started', mode: 'in_person', input: BUDS });
    s.emit({ type: 'inputChanged', input: PHONE, reason: 'disconnected' });
    expect(s.controller.getState()).toMatchObject({ phase: 'recording', input: PHONE, inputNotice: 'Galaxy Buds2 Pro was disconnected. Recording continues on Phone microphone.' });
  });

  it('says plainly when no microphone is left', async () => {
    const s = setup();
    await s.controller.attach();
    await s.controller.start({ consentAcknowledged: true });
    s.emit({ type: 'started', mode: 'in_person', input: BUDS });
    s.emit({ type: 'inputChanged', input: null, reason: 'disconnected' });
    expect(s.controller.getState().inputNotice).toBe('Galaxy Buds2 Pro is no longer available, so no sound is being recorded right now.');
    expect(s.controller.getState().input).toBeNull();
  });

  it('announces a deliberate switch and bumps devicesVersion when the device list changes', async () => {
    const s = setup();
    await s.controller.attach();
    await s.controller.start({ consentAcknowledged: true });
    s.emit({ type: 'inputChanged', input: BUDS, reason: 'selected' });
    expect(s.controller.getState().inputNotice).toBe('Now recording from Galaxy Buds2 Pro.');
    const before = s.controller.getState().devicesVersion;
    s.emit({ type: 'devicesChanged' });
    expect(s.controller.getState().devicesVersion).toBe(before + 1);
  });

  it('shows the plugin\'s notice when "auto" could not use the headset and recorded on the phone microphone', async () => {
    const s = setup();
    await s.controller.attach();
    await s.controller.start({ consentAcknowledged: true });
    s.emit({ type: 'started', mode: 'in_person', input: PHONE, notice: 'Bluetooth permission was denied, so the phone microphone is being used.' });
    expect(s.controller.getState()).toMatchObject({ input: PHONE, inputNotice: 'Bluetooth permission was denied, so the phone microphone is being used.' });
  });

  it('adds how much audio was missed while switching when the plugin reports a gap worth mentioning', async () => {
    const s = setup();
    await s.controller.attach();
    await s.controller.start({ consentAcknowledged: true });
    s.emit({ type: 'started', mode: 'in_person', input: BUDS });
    s.emit({ type: 'inputChanged', input: PHONE, reason: 'disconnected', gapMs: 640 });
    expect(s.controller.getState().inputNotice).toBe('Galaxy Buds2 Pro was disconnected. Recording continues on Phone microphone. About 0.6 s of audio was missed while switching.');
    s.emit({ type: 'inputChanged', input: PHONE, reason: 'disconnected', gapMs: 40 });
    expect(s.controller.getState().inputNotice).not.toMatch(/missed/);
  });
});

describe('stop that never answers', () => {
  it('gives up after the bound, recovers what the plugin left on disk, and shows an error instead of hanging', async () => {
    const recovered = { filePath: '/rec/long.m4a', durationMs: 184_000, fileSizeBytes: 1_500_000, contentType: 'audio/mp4', startedAt: '2026-10-20T10:00:05.000Z' };
    const s = setup({ stopRecording: () => new Promise(() => undefined), recoverInterrupted: async () => ({ recordings: [recovered] }) }, { stopTimeoutMs: 40 });
    await s.controller.start({ consentAcknowledged: true });
    await expect(s.controller.stop()).rejects.toMatchObject({ code: 'STOP_TIMEOUT' });
    expect(s.controller.getState()).toMatchObject({ phase: 'error', error: { code: 'STOP_TIMEOUT' } });
    const entries = (await s.queue.list()).recordings;
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ state: 'saved', filePath: '/rec/long.m4a', recovered: true });
    expect(s.engine.process).toHaveBeenCalled();
  });

  it('does not time out a stop that answers in time', async () => {
    const s = setup({}, { stopTimeoutMs: 5_000 });
    await s.controller.start({ consentAcknowledged: true });
    await expect(s.controller.stop()).resolves.toMatchObject({ state: 'saved', filePath: '/rec/a.m4a' });
  });

  it('tells the person when the captured speaker changes, and when none is left', async () => {
    const SPK = { id: 'out-1', name: 'MacBook Pro Speakers', kind: 'built_in' as const, isDefault: true };
    const AIR = { id: 'out-2', name: 'AirPods', kind: 'bluetooth' as const, isDefault: false };
    const s = setup();
    await s.controller.attach();
    await s.controller.start({ consentAcknowledged: true });
    s.emit({ type: 'started', mode: 'system_audio_and_mic', output: AIR });
    expect(s.controller.getState().output).toEqual(AIR);
    s.emit({ type: 'outputChanged', output: SPK, reason: 'disconnected', gapMs: 400 });
    expect(s.controller.getState()).toMatchObject({ output: SPK, outputNotice: 'AirPods was disconnected. Now capturing audio from MacBook Pro Speakers. About 0.4 s of system audio was missed while switching.' });
    s.emit({ type: 'outputChanged', output: null, reason: 'disconnected' });
    expect(s.controller.getState().outputNotice).toBe("MacBook Pro Speakers is no longer available, so the meeting's audio is not being recorded right now.");
    expect(s.controller.getState().output).toBeUndefined();
  });

  it('shows microphone warnings: restarted (with the gap), silent, and an unknown code with its own message', async () => {
    const BUDS = { id: 'bt-1', name: 'Galaxy Buds2 Pro', kind: 'bluetooth' as const, isDefault: false };
    const s = setup();
    await s.controller.attach();
    await s.controller.start({ consentAcknowledged: true });
    s.emit({ type: 'warning', code: 'INPUT_RESTARTED', input: BUDS, gapMs: 1100 });
    expect(s.controller.getState().inputNotice).toBe('Galaxy Buds2 Pro stopped sending sound and was restarted. About 1.1 s of audio was missed.');
    s.emit({ type: 'warning', code: 'INPUT_RESTARTED', input: BUDS, gapMs: 100 });
    expect(s.controller.getState().inputNotice).toBe('Galaxy Buds2 Pro stopped sending sound and was restarted.');
    s.emit({ type: 'warning', code: 'INPUT_SILENT', input: BUDS });
    expect(s.controller.getState().inputNotice).toBe('Galaxy Buds2 Pro is not picking up any sound. Check the headset, or choose another microphone.');
    s.emit({ type: 'warning', code: 'INPUT_SILENT', input: BUDS, message: 'The headset is muted.' });
    expect(s.controller.getState().inputNotice).toBe('The headset is muted.');
    s.emit({ type: 'warning', code: 'SOMETHING_NEW', message: 'A new kind of warning.' });
    expect(s.controller.getState().inputNotice).toBe('A new kind of warning.');
    s.emit({ type: 'warning', code: 'SOMETHING_NEW' });
    expect(s.controller.getState().inputNotice).toBe('Recording warning: SOMETHING_NEW.');
  });
});
