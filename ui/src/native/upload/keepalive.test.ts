import { describe, expect, it } from 'vitest';
import { decideKeepAlive, MAX_BACKOFF_KEEPALIVE_MS } from '@/native/upload/keepalive';
import type { LocalRecording } from '@/native/upload/queue';

const rec = (state: LocalRecording['state'], retryable?: boolean): LocalRecording =>
  ({ clientRecordingId: state, state, error: retryable === undefined ? undefined : { message: 'x', code: null, retryable, at: '' } }) as LocalRecording;

describe('decideKeepAlive', () => {
  it('is off for an empty queue and for finished, aborted or still-recording entries', () => {
    expect(decideKeepAlive([], 0, null)).toEqual({ active: false, waitingSince: null });
    expect(decideKeepAlive([rec('done'), rec('aborted'), rec('recording')], 0, null).active).toBe(false);
  });
  it('is on while a recording is saved or uploading', () => {
    expect(decideKeepAlive([rec('saved')], 5, null)).toEqual({ active: true, waitingSince: null });
    expect(decideKeepAlive([rec('uploading'), rec('done')], 5, 1).active).toBe(true);
  });
  it('is off for failures that need the user', () => {
    expect(decideKeepAlive([rec('failed', false)], 0, null).active).toBe(false);
  });
  it('stays on during a backoff wait, then releases after the bound', () => {
    const q = [rec('failed', true)];
    const first = decideKeepAlive(q, 1000, null);
    expect(first).toEqual({ active: true, waitingSince: 1000 });
    expect(decideKeepAlive(q, 1000 + MAX_BACKOFF_KEEPALIVE_MS - 1, first.waitingSince).active).toBe(true);
    expect(decideKeepAlive(q, 1000 + MAX_BACKOFF_KEEPALIVE_MS, first.waitingSince).active).toBe(false);
  });
  it('restarts the bound when work goes in flight again', () => {
    const waiting = decideKeepAlive([rec('failed', true)], 0, null);
    const flying = decideKeepAlive([rec('uploading')], 50, waiting.waitingSince);
    expect(flying.waitingSince).toBeNull();
    expect(decideKeepAlive([rec('failed', true)], 60, flying.waitingSince).waitingSince).toBe(60);
  });
});
