/**
 * The one recorder contract every platform implements (iOS/Android: native capture in a foreground service / audio session;
 * desktop: a capture-helper process). Shared UI codes against this file only.
 */
export type CaptureMode =
  /** Phone, or laptop mic only: people in the same room. */
  | 'in_person'
  /** Desktop botless: the meeting's system audio plus the user's mic. */
  | 'system_audio_and_mic';

export interface RecorderCapabilities {
  /** Modes this platform can actually do right now. Empty means "cannot record here". */
  modes: CaptureMode[];
  /**
   * True when the implementation is a stand-in that produces NO audio. The UI must refuse to present a stub
   * recording as a real one.
   */
  isStub: boolean;
}

export type PermissionState = 'granted' | 'denied' | 'prompt';
export interface RecorderPermissions {
  microphone: PermissionState;
}

export type AudioDeviceKind = 'built_in' | 'bluetooth' | 'usb' | 'wired' | 'virtual' | 'other';

export interface AudioDevice {
  /** Opaque, stable-while-connected id to pass back to startRecording (Android AudioDeviceInfo id, macOS device UID, Windows endpoint id). */
  id: string;
  /** Name for people ("Galaxy Buds2 Pro", "MacBook Pro Microphone"). */
  name: string;
  kind: AudioDeviceKind;
  /** True for the system's current default in this direction (what 'auto' would pick on a desktop). */
  isDefault: boolean;
  /** Informational. Bluetooth headset microphones are typically 8-16 kHz: the UI warns that quality is lower. */
  sampleRateHz?: number;
}

/** The devices a person can pick from right now. */
export interface AudioDevices {
  inputs: AudioDevice[];
  /** Desktop only: where the meeting's audio is played. Mobile returns []. */
  outputs: AudioDevice[];
  /**
   * Android 12+: a Bluetooth microphone is connected but the Bluetooth permission is missing, so it is NOT listed. The UI must
   * say so (see `notice`) rather than letting the person think no headset is connected.
   */
  bluetoothPermission?: 'granted' | 'denied';
  /** Human text explaining anything unusual about this list (for example the hidden Bluetooth device above). Show it. */
  notice?: string;
}

/** 'auto' = follow the system: use a connected headset microphone if there is one, otherwise the built-in microphone. */
export type DeviceChoice = 'auto' | (string & {});

export interface StartRecordingOptions {
  mode: CaptureMode;
  /** Microphone to record from. Omitted = 'auto'. An id that is no longer connected is an ERROR, never a silent fallback. */
  inputDeviceId?: DeviceChoice;
  /**
   * Desktop 'system_audio_and_mic' only: capture the audio played to this output device. Omitted = the system default
   * output. Ignored on mobile.
   */
  outputDeviceId?: DeviceChoice;
  /** The user has been shown the recording-consent notice for this recording. Implementations refuse to start without it. */
  consentAcknowledged: true;
}

export interface StopRecordingResult {
  /** Absolute path of the local audio file, or null for a stub that wrote none. */
  filePath: string | null;
  durationMs: number;
  fileSizeBytes: number;
  /** MIME type of the file, one the server accepts (audio/mp4 for m4a). */
  contentType: string;
  isStub: boolean;
}

/** A recording a previous run left behind (process killed, device rebooted, battery died) and the plugin salvaged. */
export interface RecoveredRecording {
  filePath: string;
  durationMs: number;
  fileSizeBytes: number;
  contentType: string;
  /** When the audio file was started (file creation time). ISO-8601. */
  startedAt: string;
}

export type InterruptionReason = 'call' | 'audio_focus' | 'system';

export type RecorderEvent =
  | {
      type: 'started';
      mode: CaptureMode;
      input?: AudioDevice;
      output?: AudioDevice;
      /** Set when 'auto' could not use a headset and recorded on the built-in microphone instead. Show it. */
      notice?: string;
    }
  | { type: 'level'; rms: number }
  /** Capture is paused by the OS (a phone call, another app took the microphone). Audio during the gap is NOT recorded. */
  | { type: 'interrupted'; reason: InterruptionReason }
  | { type: 'resumed' }
  /**
   * The microphone in use changed while recording (the headset was switched off, or the person picked another). Recording
   * CONTINUES on `input`; `reason` says why. `input: null` means no microphone is available and capture is paused (an
   * 'interrupted' event follows). Never emitted silently: the UI must show it.
   */
  | { type: 'inputChanged'; input: AudioDevice | null; reason: 'disconnected' | 'fallback' | 'selected'; /** Audio NOT captured, in ms, measured from the last real audio the lane delivered to the replacement's first buffer (the file holds silence for this long). */ gapMs?: number; /** Part of gapMs that passed before the loss was detected (a headset that went silent before the OS noticed). */ detectMs?: number }
  /**
   * Desktop only: the output whose audio is being captured changed (the speaker or headset was disconnected, or the person
   * picked another). Capture of the microphone is unaffected; `gapMs` is system audio NOT captured while switching.
   * `output: null` means no output is available and no system audio is being recorded right now.
   */
  | { type: 'outputChanged'; output: AudioDevice | null; reason: 'disconnected' | 'fallback' | 'selected'; gapMs?: number; detectMs?: number }
  /**
   * Capture is running but something is wrong that the person should know. INPUT_RESTARTED: a microphone stopped delivering
   * audio and was restarted (`gapMs` of audio missed). INPUT_SILENT: a Bluetooth microphone is delivering only silence
   * (profile switch or a muted headset). Unknown codes carry a human `message`. Always shown, never swallowed.
   */
  | { type: 'warning'; code: 'INPUT_RESTARTED' | 'INPUT_SILENT' | (string & {}); input?: AudioDevice; gapMs?: number; detectMs?: number; message?: string }
  /** The list of available devices changed (a headset connected or disconnected): pickers should call listAudioDevices(). */
  | { type: 'devicesChanged' }
  /** Capture ended without stopRecording(): helper crash, device lost. Whatever was captured is recoverable. */
  | { type: 'failed'; message: string };

export interface UploadPartOptions {
  /** Presigned URL. Never logged. */
  url: string;
  filePath: string;
  offset: number;
  length: number;
}

export interface SpreixRecorderPlugin {
  getCapabilities(): Promise<RecorderCapabilities>;
  checkPermissions(): Promise<RecorderPermissions>;
  requestPermissions(): Promise<RecorderPermissions>;
  /** Devices to offer in the pickers. Works without microphone permission (names only). */
  listAudioDevices(): Promise<AudioDevices>;
  /**
   * Rejects with `code`: INPUT_NOT_AVAILABLE (an explicit inputDeviceId is not connected), BLUETOOTH_PERMISSION_DENIED (an
   * explicit Bluetooth id, permission denied), PERMISSION_DENIED (microphone), INPUT_DEVICE_NOT_FOUND / OUTPUT_DEVICE_NOT_FOUND
   * (desktop: an explicit id is not connected), OUTPUT_DEVICE_UNSUPPORTED (desktop: that output cannot be captured, e.g. an
   * aggregate or multi-output device), NO_INPUT_DEVICE / NO_OUTPUT_DEVICE, plus platform-specific codes.
   */
  startRecording(options: StartRecordingOptions): Promise<void>;
  /** Rejects with `code` STOP_TIMEOUT if the platform does not finish within a bound (audio is kept on disk and recovered). */
  stopRecording(): Promise<StopRecordingResult>;
  /** Salvage recordings an earlier run left half-finished. Safe to call at every start. */
  recoverInterrupted(): Promise<{ recordings: RecoveredRecording[] }>;
  /**
   * Stream `length` bytes of `filePath` starting at `offset` to a presigned URL with an HTTP PUT, natively (no bytes cross the
   * JS bridge, no CORS, survives a large file). Resolves with the part's ETag header; REJECTS with `code: 'HTTP_<status>'`
   * for a non-2xx answer and `code: 'NETWORK'` for a transport failure.
   */
  uploadPart(options: UploadPartOptions): Promise<{ etag: string }>;
  /**
   * Keep the app process alive while uploads are in flight (Android: a short-lived foreground service with a visible
   * "Uploading your recording" notification, so the OS does not freeze the app ~45 s after the screen turns off). `active: true`
   * while the upload queue has work, `false` the moment it is empty. Idempotent. Other platforms: a no-op that resolves.
   */
  keepAliveForUploads(options: { active: boolean }): Promise<void>; // rejects KEEPALIVE_REFUSED if the OS refuses to start the service
  getFileInfo(options: { filePath: string }): Promise<{ exists: boolean; sizeBytes: number }>;
  deleteFile(options: { filePath: string }): Promise<void>;
  addListener(
    eventName: 'recorderEvent',
    listener: (event: RecorderEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}
