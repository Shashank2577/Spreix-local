import { describe, expect, it } from 'vitest';
import { describeEntry, formatClock } from '@/app-shell/record/entry-status';
import type { LocalRecording } from '@/native/upload/queue';

const base: LocalRecording = {
  clientRecordingId: 'a', source: 'mobile', title: 't', startedAt: '2026-10-20T00:00:00Z', contentType: 'audio/mp4', consentSent: false,
  parts: [], state: 'saved', attempts: 0, createdAt: '2026-10-20T00:00:00Z', updatedAt: '2026-10-20T00:00:00Z',
};
const failed = (error: LocalRecording['error']): LocalRecording => ({ ...base, state: 'failed', error });
const err = (code: string | null, retryable: boolean, extra = {}) => ({ message: 'm', code, retryable, at: 'x', ...extra });

describe('describeEntry', () => {
  it('saved: waiting, can be discarded', () => {
    expect(describeEntry(base)).toMatchObject({ tone: 'muted', actions: ['discard'] });
  });
  it('uploading: shows a percentage from progress, capped at 99 until the server accepts it', () => {
    const s = (up: number) => describeEntry({ ...base, state: 'uploading' }, { clientRecordingId: 'a', state: 'uploading', uploadedBytes: up, totalBytes: 100 });
    expect(s(40).label).toBe('Uploading 40%');
    expect(s(100).label).toBe('Uploading 99%');
    expect(describeEntry({ ...base, state: 'uploading' }).label).toBe('Uploading…');
  });
  it('done: offers to open the recording only when the server id is known', () => {
    expect(describeEntry({ ...base, state: 'done', serverId: 's' }).actions).toEqual(['open']);
    expect(describeEntry({ ...base, state: 'done' }).actions).toEqual([]);
  });
  it('a retryable failure says it will retry and shows why', () => {
    expect(describeEntry(failed(err(null, true)))).toMatchObject({ label: 'Will retry automatically', detail: 'm', tone: 'warn', actions: ['retry', 'discard'] });
  });
  it('quota: offers the upgrade link only when one exists', () => {
    expect(describeEntry(failed(err('QUOTA_EXCEEDED', false, { upgradeUrl: 'https://x' }))).actions).toEqual(['upgrade', 'retry']);
    expect(describeEntry(failed(err('QUOTA_EXCEEDED', false))).actions).toEqual(['retry']);
  });
  it('missing consent asks the person to confirm instead of silently failing', () => {
    expect(describeEntry(failed(err('CONSENT_MISSING', false)))).toMatchObject({ label: 'Needs your confirmation', actions: ['attest', 'discard'] });
  });
  it('a missing audio file can only be discarded', () => {
    for (const code of ['FILE_MISSING', 'FILE_UNREADABLE', 'FILE_EMPTY']) expect(describeEntry(failed(err(code, false))).actions).toEqual(['discard']);
  });
  it('any other non-retryable failure is shown with its message and both actions', () => {
    expect(describeEntry(failed(err('E1014', false)))).toMatchObject({ label: 'Cannot be uploaded', tone: 'error', actions: ['retry', 'discard'] });
  });
  it('a failed entry with no recorded error is still an error, never "ok"', () => {
    expect(describeEntry(failed(undefined)).tone).toBe('error');
  });
});

describe('formatClock', () => {
  it('formats m:ss and h:mm:ss', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(61_500)).toBe('1:01');
    expect(formatClock(3_661_000)).toBe('1:01:01');
    expect(formatClock(-5)).toBe('0:00');
  });
});
