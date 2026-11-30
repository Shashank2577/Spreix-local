/**
 * Orchestrates one recording from "I want to record" to "the file is queued for upload".
 *
 * Rules (each is a way recordings or evidence get lost or forged):
 *  - Recording starts only after the notice was acknowledged, and the queue entry (with the consent record) is persisted
 *    BEFORE the microphone opens, so a crash mid-recording can be matched back to its consent afterwards.
 *  - A stub recorder (no audio) is refused loudly; it can never produce an upload.
 *  - stop() resolves only when a real, readable file exists, and only then is the entry moved to `saved` for upload.
 *  - Recordings the OS or a crash cut short are recovered, adopted into their entry, and surfaced - never dropped.
 *  - Errors are thrown or exposed in `state`, never swallowed.
 */
import type { AudioDevice, AudioDevices, CaptureMode, RecorderCapabilities, RecorderEvent, RecoveredRecording, SpreixRecorderPlugin, StopRecordingResult } from 'spreix-recorder';
import { acknowledgedBeforeRecording, attestedAfterTheFact } from '@/native/recorder/consent';
import type { UploadEngine } from '@/native/upload/engine';
import type { LocalRecording, RecordingQueue } from '@/native/upload/queue';

export type RecorderPhase = 'idle' | 'starting' | 'recording' | 'interrupted' | 'stopping' | 'error';

export interface RecorderState {
  phase: RecorderPhase;
  clientRecordingId?: string;
  /** Milliseconds actually recorded (excludes interruptions), updated on every level event. */
  elapsedMs: number;
  level: number;
  /** Why capture is paused, while `phase === 'interrupted'`. */
  interruption?: 'call' | 'audio_focus' | 'system';
  error?: { code: string; message: string };
  /** The microphone (and, on desktop, the output whose audio is captured) in use right now. */
  input?: AudioDevice | null;
  output?: AudioDevice;
  /** Why the microphone changed during this recording (headset switched off, ...). Shown to the person, never silent. */
  inputNotice?: string;
  /** Same for the captured speaker on desktop. */
  outputNotice?: string;
  /** Bumped when the list of available devices changes, so pickers refresh. */
  devicesVersion: number;
}

export class RecorderError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = 'RecorderError';
  }
}

export interface RecorderControllerDeps {
  plugin: Pick<SpreixRecorderPlugin, 'getCapabilities' | 'listAudioDevices' | 'checkPermissions' | 'requestPermissions' | 'startRecording' | 'stopRecording' | 'recoverInterrupted' | 'addListener'>;
  queue: RecordingQueue;
  engine: Pick<UploadEngine, 'process'>;
  /** 'mobile' for phones, 'desktop' for the Electron shell. */
  source: 'mobile' | 'desktop';
  now?: () => Date;
  uuid?: () => string;
  locale?: string;
  /** How long stop() waits for the plugin before it gives up and recovers from disk. Finalising a long recording is not instant. */
  stopTimeoutMs?: number;
}

const ADOPT_WINDOW_MS = 60_000;
const LEVEL_TICK_MS = 250;
const DEFAULT_STOP_TIMEOUT_MS = 120_000;

export class RecorderController {
  private state: RecorderState = { phase: 'idle', elapsedMs: 0, level: 0, devicesVersion: 0 };
  private listeners = new Set<(s: RecorderState) => void>();
  private removeEventListener?: () => Promise<void>;
  private lastTickAt = 0;

  private readonly now: () => Date;
  private readonly uuid: () => string;

  constructor(private readonly d: RecorderControllerDeps) {
    this.now = d.now ?? (() => new Date());
    this.uuid = d.uuid ?? (() => crypto.randomUUID());
  }

  getState(): RecorderState {
    return this.state;
  }

  subscribe(listener: (s: RecorderState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Call once when the app starts: listens to the plugin and salvages recordings an earlier run left behind. */
  async attach(): Promise<RecoveredEntry[]> {
    const handle = await this.d.plugin.addListener('recorderEvent', (e) => this.onEvent(e));
    this.removeEventListener = () => handle.remove();
    return this.recover();
  }

  async detach(): Promise<void> {
    await this.removeEventListener?.();
  }

  async capabilities(): Promise<RecorderCapabilities> {
    return this.d.plugin.getCapabilities();
  }

  /** Devices to offer in the pickers. Rejects (the UI shows why) rather than pretending there are none. */
  async listDevices(): Promise<AudioDevices> {
    return this.d.plugin.listAudioDevices();
  }

  /** Ask for the microphone. Resolves the final state; the caller decides what to show for 'denied'. */
  async ensureMicrophone(): Promise<'granted' | 'denied' | 'prompt'> {
    const current = await this.d.plugin.checkPermissions();
    if (current.microphone === 'granted') return 'granted';
    return (await this.d.plugin.requestPermissions()).microphone;
  }

  async start(opts: { title?: string; consentAcknowledged: boolean; mode?: CaptureMode; inputDeviceId?: string; outputDeviceId?: string }): Promise<LocalRecording> {
    if (this.state.phase !== 'idle' && this.state.phase !== 'error') throw new RecorderError('A recording is already in progress.', 'BUSY');
    if (opts.consentAcknowledged !== true) throw new RecorderError('The recording notice must be acknowledged first.', 'CONSENT_REQUIRED');

    const caps = await this.d.plugin.getCapabilities();
    const mode: CaptureMode = opts.mode ?? (caps.modes.includes('in_person') ? 'in_person' : caps.modes[0]);
    if (caps.isStub) throw new RecorderError('Recording is not available in this build yet (audio capture is not implemented on this platform).', 'STUB_RECORDER');
    if (!mode || !caps.modes.includes(mode)) throw new RecorderError('This device cannot record in that mode.', 'UNSUPPORTED_MODE');
    if ((await this.ensureMicrophone()) !== 'granted') throw new RecorderError('Microphone permission is required to record.', 'PERMISSION_DENIED');

    const now = this.now();
    const entry: LocalRecording = {
      clientRecordingId: this.uuid(),
      source: this.d.source,
      title: opts.title?.trim() || `Recording ${now.toLocaleDateString()} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      startedAt: now.toISOString(),
      contentType: 'audio/mp4',
      consent: acknowledgedBeforeRecording(now, this.d.locale),
      consentSent: false,
      parts: [],
      state: 'recording',
      attempts: 0,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    await this.d.queue.put(entry); // before the microphone opens
    this.set({ phase: 'starting', clientRecordingId: entry.clientRecordingId, elapsedMs: 0, level: 0, error: undefined, interruption: undefined, input: undefined, output: undefined, inputNotice: undefined, outputNotice: undefined });
    try {
      await this.d.plugin.startRecording({
        mode,
        consentAcknowledged: true,
        ...(opts.inputDeviceId && opts.inputDeviceId !== 'auto' ? { inputDeviceId: opts.inputDeviceId } : {}),
        ...(opts.outputDeviceId && opts.outputDeviceId !== 'auto' ? { outputDeviceId: opts.outputDeviceId } : {}),
      });
    } catch (e) {
      await this.d.queue.remove(entry.clientRecordingId); // nothing was captured; leave no phantom entry
      const err = toRecorderError(e);
      this.set({ phase: 'error', clientRecordingId: undefined, elapsedMs: 0, level: 0, error: { code: err.code, message: err.message } });
      throw err;
    }
    this.lastTickAt = Date.now();
    this.set({ phase: 'recording' });
    return entry;
  }

  /** Stops capture and queues the file for upload. Resolves with the saved entry; the upload runs in the background. */
  async stop(): Promise<LocalRecording> {
    const id = this.state.clientRecordingId;
    if (!id || (this.state.phase !== 'recording' && this.state.phase !== 'interrupted')) throw new RecorderError('No recording is in progress.', 'NOT_RECORDING');
    this.set({ phase: 'stopping' });
    let result: StopRecordingResult;
    try {
      result = await this.stopWithTimeout();
    } catch (e) {
      const err = toRecorderError(e);
      // Whatever was captured is kept on disk by the plugin: recover it instead of losing the recording.
      await this.recover().catch(() => undefined);
      this.set({ phase: 'error', error: { code: err.code, message: err.message } });
      throw err;
    }
    if (result.isStub || !result.filePath) {
      this.set({ phase: 'error', error: { code: 'STUB_RECORDER', message: 'The recorder produced no audio file.' } });
      throw new RecorderError('The recorder produced no audio file.', 'STUB_RECORDER');
    }
    const saved = await this.d.queue.update(id, (r) => {
      r.filePath = result.filePath!;
      r.fileSizeBytes = result.fileSizeBytes;
      r.durationMs = result.durationMs;
      r.contentType = result.contentType;
      r.state = 'saved';
    });
    this.set({ phase: 'idle', clientRecordingId: undefined, elapsedMs: 0, level: 0, interruption: undefined, input: undefined, output: undefined, inputNotice: undefined, outputNotice: undefined });
    void this.d.engine.process(id); // never awaited here: it persists its own outcome and failures are visible on the entry
    return saved;
  }

  /** Salvage recordings an earlier run left half-finished, attach them to their entry (or create one) and queue the upload. */
  async recover(): Promise<RecoveredEntry[]> {
    const { recordings } = await this.d.plugin.recoverInterrupted();
    const out: RecoveredEntry[] = [];
    for (const rec of recordings) out.push(await this.adopt(rec));
    return out;
  }

  /** The recovery found audio whose original acknowledgement is unknown: the user confirms after the fact (weaker evidence, labelled). */
  async attestConsent(clientRecordingId: string): Promise<LocalRecording> {
    const saved = await this.d.queue.update(clientRecordingId, (r) => {
      r.consent = attestedAfterTheFact(this.now(), this.d.locale);
      r.error = undefined;
      r.state = 'saved';
    });
    void this.d.engine.process(clientRecordingId);
    return saved;
  }

  /** The plugin must answer; if it never does, fail loudly instead of leaving the screen on "Saving…" for ever. */
  private stopWithTimeout(): Promise<StopRecordingResult> {
    const ms = this.d.stopTimeoutMs ?? DEFAULT_STOP_TIMEOUT_MS;
    return new Promise<StopRecordingResult>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new RecorderError('Saving the recording took too long. What was recorded is kept on this device and will be recovered.', 'STOP_TIMEOUT')),
        ms,
      );
      this.d.plugin.stopRecording().then(
        (r) => { clearTimeout(timer); resolve(r); },
        (e) => { clearTimeout(timer); reject(e); },
      );
    });
  }

  // ── internals ────────────────────────────────────────────────────────────────────────────────────────────────────
  private async adopt(rec: RecoveredRecording): Promise<RecoveredEntry> {
    const { recordings } = await this.d.queue.list();
    if (recordings.some((r) => r.filePath === rec.filePath)) return { entry: recordings.find((r) => r.filePath === rec.filePath)!, adopted: 'already-known' };

    const startedMs = Date.parse(rec.startedAt);
    const waiting = recordings.find((r) => r.state === 'recording' && Math.abs(Date.parse(r.startedAt) - startedMs) <= ADOPT_WINDOW_MS);
    const apply = (r: LocalRecording) => {
      r.filePath = rec.filePath;
      r.fileSizeBytes = rec.fileSizeBytes;
      r.durationMs = rec.durationMs;
      r.contentType = rec.contentType;
      r.recovered = true;
      r.state = 'saved';
    };
    if (waiting) {
      const entry = await this.d.queue.update(waiting.clientRecordingId, apply);
      void this.d.engine.process(entry.clientRecordingId);
      return { entry, adopted: 'matched-recording' };
    }
    // No entry to match: a recording from before this build, or one whose entry was lost. Keep the audio; consent must be attested.
    const now = this.now().toISOString();
    const entry: LocalRecording = {
      clientRecordingId: this.uuid(), source: this.d.source, title: `Recovered recording ${new Date(rec.startedAt).toLocaleString()}`,
      startedAt: rec.startedAt, contentType: rec.contentType, consentSent: false, parts: [], state: 'saved', attempts: 0, createdAt: now, updatedAt: now,
    };
    apply(entry);
    await this.d.queue.put(entry);
    void this.d.engine.process(entry.clientRecordingId); // fails fast with CONSENT_MISSING until attestConsent(): visible in the queue
    return { entry, adopted: 'orphan' };
  }

  private onEvent(e: RecorderEvent) {
    const now = Date.now();
    switch (e.type) {
      case 'level': {
        const elapsed = this.state.phase === 'recording' ? this.state.elapsedMs + Math.min(now - this.lastTickAt, LEVEL_TICK_MS * 4) : this.state.elapsedMs;
        this.lastTickAt = now;
        this.set({ level: e.rms, elapsedMs: elapsed });
        break;
      }
      case 'interrupted':
        this.set({ phase: 'interrupted', interruption: e.reason, level: 0 });
        break;
      case 'resumed':
        this.lastTickAt = now;
        this.set({ phase: 'recording', interruption: undefined });
        break;
      case 'failed':
        // The plugin stopped capturing on its own. What exists on disk is recovered, then the error is shown.
        void this.recover().catch(() => undefined);
        this.set({ phase: 'error', level: 0, error: { code: 'RECORDING_FAILED', message: e.message } });
        break;
      case 'started':
        this.set({ input: e.input ?? this.state.input, output: e.output ?? this.state.output, inputNotice: e.notice });
        break;
      case 'inputChanged': {
        const was = this.state.input?.name;
        const notice =
          e.input === null
            ? `${was ?? 'The microphone'} is no longer available, so no sound is being recorded right now.`
            : e.reason === 'selected'
              ? `Now recording from ${e.input.name}.`
              : `${was ?? 'Your microphone'} was disconnected. Recording continues on ${e.input.name}.${e.gapMs && e.gapMs >= 250 ? ` About ${(e.gapMs / 1000).toFixed(1)} s of audio was missed while switching.` : ''}`;
        this.set({ input: e.input, inputNotice: notice });
        break;
      }
      case 'outputChanged': {
        const was = this.state.output?.name;
        const gap = e.gapMs && e.gapMs >= 250 ? ` About ${(e.gapMs / 1000).toFixed(1)} s of system audio was missed while switching.` : '';
        const notice =
          e.output === null
            ? `${was ?? 'The speaker'} is no longer available, so the meeting's audio is not being recorded right now.`
            : e.reason === 'selected'
              ? `Now capturing audio from ${e.output.name}.`
              : `${was ?? 'Your speaker'} was disconnected. Now capturing audio from ${e.output.name}.${gap}`;
        this.set({ output: e.output ?? undefined, outputNotice: notice });
        break;
      }
      case 'warning': {
        const name = e.input?.name ?? 'The microphone';
        const gap = e.gapMs && e.gapMs >= 250 ? ` About ${(e.gapMs / 1000).toFixed(1)} s of audio was missed.` : '';
        const text =
          e.code === 'INPUT_RESTARTED'
            ? `${name} stopped sending sound and was restarted.${gap}`
            : e.code === 'INPUT_SILENT'
              ? e.message ?? `${name} is not picking up any sound. Check the headset, or choose another microphone.`
              : e.message ?? `Recording warning: ${e.code}.`;
        this.set({ inputNotice: text });
        break;
      }
      case 'devicesChanged':
        this.set({ devicesVersion: this.state.devicesVersion + 1 });
        break;
    }
  }

  private set(patch: Partial<RecorderState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l(this.state));
  }
}

export interface RecoveredEntry {
  entry: LocalRecording;
  adopted: 'matched-recording' | 'orphan' | 'already-known';
}

function toRecorderError(e: unknown): RecorderError {
  if (e instanceof RecorderError) return e;
  const code = String((e as { code?: unknown } | null)?.code ?? 'UNKNOWN');
  const message = e instanceof Error ? e.message : String((e as { message?: unknown } | null)?.message ?? e);
  return new RecorderError(message, code);
}
