import type { Progress } from '@/native/upload/engine';
import type { LocalRecording } from '@/native/upload/queue';

export type EntryAction = 'retry' | 'discard' | 'open' | 'attest' | 'upgrade';
export type Tone = 'live' | 'active' | 'ok' | 'muted' | 'warn' | 'error';

export interface EntryStatus {
  label: string;
  detail?: string;
  tone: Tone;
  actions: EntryAction[];
}

/** What to tell the person about one recording in the queue, and what they can do about it. Pure, so it is easy to test. */
export function describeEntry(entry: LocalRecording, progress?: Progress): EntryStatus {
  const err = entry.error;
  switch (entry.state) {
    case 'recording':
      return { label: 'Recording…', tone: 'live', actions: [] };
    case 'saved':
      return { label: 'Saved on this device. Waiting to upload.', tone: 'muted', actions: ['discard'] };
    case 'uploading': {
      const pct = progress && progress.totalBytes > 0 ? Math.min(99, Math.floor((progress.uploadedBytes / progress.totalBytes) * 100)) : null;
      return { label: pct === null ? 'Uploading…' : `Uploading ${pct}%`, tone: 'active', actions: [] };
    }
    case 'done':
      return { label: 'Uploaded', detail: 'Transcript and notes will appear in your library shortly.', tone: 'ok', actions: entry.serverId ? ['open'] : [] };
    case 'aborted':
      return { label: 'Discarded', tone: 'muted', actions: [] };
    case 'failed': {
      if (!err) return { label: 'Upload failed', tone: 'error', actions: ['retry', 'discard'] };
      if (err.retryable && err.code === 'SLOW_CONNECTION') return { label: 'Paused: slow connection', detail: err.message, tone: 'warn', actions: ['retry', 'discard'] };
    if (err.retryable) return { label: 'Will retry automatically', detail: err.message, tone: 'warn', actions: ['retry', 'discard'] };
      switch (err.code) {
        case 'QUOTA_EXCEEDED':
          return { label: 'Plan limit reached', detail: err.message, tone: 'error', actions: err.upgradeUrl ? ['upgrade', 'retry'] : ['retry'] };
        case 'CONSENT_MISSING':
          return { label: 'Needs your confirmation', detail: 'This recording has no record that everyone was told. Confirm to upload it.', tone: 'error', actions: ['attest', 'discard'] };
        case 'FILE_MISSING':
        case 'FILE_UNREADABLE':
        case 'FILE_EMPTY':
          return { label: 'The audio file is missing', detail: err.message, tone: 'error', actions: ['discard'] };
        default:
          return { label: 'Cannot be uploaded', detail: err.message, tone: 'error', actions: ['retry', 'discard'] };
      }
    }
  }
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0');
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}
