import type { LocalRecording } from '@/native/upload/queue';

/** After this long with nothing but backoff waits left, release the keep-alive; the JS retry timer carries on while the app is open. */
export const MAX_BACKOFF_KEEPALIVE_MS = 10 * 60_000;

export interface KeepAliveDecision {
  active: boolean;
  /** When the queue first held only backoff waits (null while something is in flight or the queue is idle). Feed it back in. */
  waitingSince: number | null;
}

/**
 * Should the OS be asked to keep the app process alive (Android foreground service) for uploads?
 *  - yes while any recording is saved/uploading (in flight, or about to start);
 *  - yes while a retryable failure waits for its backoff, but only for MAX_BACKOFF_KEEPALIVE_MS of pure waiting;
 *  - no when nothing is left to upload (done, aborted, still recording, or failures that need the user).
 */
export function decideKeepAlive(recordings: LocalRecording[], now: number, waitingSince: number | null): KeepAliveDecision {
  const inFlight = recordings.some((r) => r.state === 'saved' || r.state === 'uploading');
  if (inFlight) return { active: true, waitingSince: null };
  const waiting = recordings.some((r) => r.state === 'failed' && r.error?.retryable);
  if (!waiting) return { active: false, waitingSince: null };
  const since = waitingSince ?? now;
  return { active: now - since < MAX_BACKOFF_KEEPALIVE_MS, waitingSince: since };
}
