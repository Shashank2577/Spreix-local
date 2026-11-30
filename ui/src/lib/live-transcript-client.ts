/**
 * Browser side of the live transcript feed (roadmap 23 · E3/E4), without React
 * so it can be tested with a fake EventSource, fetch and timers. The
 * useLiveTranscript hook wraps it.
 *
 * Transport: EventSource on GET /api/recordings/[id]/live. The server caps each
 * connection (DEFAULT_MAX_STREAM_MS in the route) and EventSource reconnects by
 * itself, resuming after the Last-Event-ID. If EventSource gives up (readyState
 * CLOSED: proxy buffering, server restart), the feed falls back to polling
 * `?poll=1` every LIVE_POLL_MS.
 *
 * Idle budget: the server cap alone does not stop a tab from costing anything,
 * because EventSource reconnects after every capped connection. A recording
 * stuck in `recording` until the stale-recording watchdog (hours) would keep
 * every open tab polling Postgres for that whole time. So the feed tracks the
 * last time something actually happened: a segment it had not seen, or a
 * status different from the one it knew. When a connection ends (or a poll
 * comes back) and nothing has happened for LIVE_IDLE_LIMIT_MS, it closes
 * everything and reports transport 'paused'. The hook resumes on request
 * (button, tab focus or becoming visible).
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { isLocal } from '@/lib/local';
import { isLiveTerminalStatus, type LiveSegmentDTO } from '@/lib/live-transcript';

export const LIVE_POLL_MS = 3_000;
/** How long the feed may see no new segment and no status change before it
 *  stops reconnecting. Longer than one server-capped connection (10 min), so a
 *  quiet stretch of a real meeting is never cut at the first reconnect. */
export const LIVE_IDLE_LIMIT_MS = 15 * 60_000;

// EventSource.CLOSED; read as a number so this runs where EventSource is absent.
const EVENT_SOURCE_CLOSED = 2;

export type LiveTransport = 'idle' | 'connecting' | 'sse' | 'poll' | 'paused';

export interface LiveFeedHandlers {
  /** `replace` is true for a snapshot (server truth), false for appended rows. */
  onSegments(segments: LiveSegmentDTO[], replace: boolean): void;
  onStatus(status: string): void;
  /** The recording reached a terminal status; the feed has closed. */
  onEnded(): void;
  onTransport(transport: LiveTransport): void;
}

export interface LiveFeedOptions {
  idleLimitMs?: number;
}

interface SSEPayload {
  recording?: { status?: string };
  segments?: LiveSegmentDTO[];
  status?: string;
}

interface PollPayload extends SSEPayload {
  /** Keyset position after the last segment returned; pass back as `after`. */
  cursor?: string | null;
}

/** Opens the feed for one recording. Returns a function that closes it. */
export function connectLiveTranscript(
  recordingId: string,
  handlers: LiveFeedHandlers,
  options: LiveFeedOptions = {},
): () => void {
  const idleLimitMs = options.idleLimitMs ?? LIVE_IDLE_LIMIT_MS;

  let stopped = false;
  let ended = false;
  let source: EventSource | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;

  let lastActivityAt = Date.now();
  let knownStatus: string | null = null;
  const seenSegmentIds = new Set<string>();

  const close = () => {
    stopped = true;
    source?.close();
    source = null;
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
  };

  const noteStatus = (status: string | undefined) => {
    if (!status || status === knownStatus) return;
    knownStatus = status;
    lastActivityAt = Date.now();
    handlers.onStatus(status);
  };

  const noteSegments = (segments: LiveSegmentDTO[] | undefined, replace: boolean) => {
    if (!segments) return;
    // A reconnect's snapshot replays rows already shown: only an id not seen
    // before is activity.
    for (const seg of segments) {
      if (!seenSegmentIds.has(seg.id)) {
        seenSegmentIds.add(seg.id);
        lastActivityAt = Date.now();
      }
    }
    handlers.onSegments(segments, replace);
  };

  const finish = (status: string | undefined) => {
    noteStatus(status);
    ended = true;
    close();
    handlers.onEnded();
  };

  /** Stops the feed if nothing has happened for the idle budget. */
  const pauseIfIdle = (): boolean => {
    if (Date.now() - lastActivityAt < idleLimitMs) return false;
    close();
    handlers.onTransport('paused');
    return true;
  };

  const applyPayload = (payload: SSEPayload, isSnapshot: boolean) => {
    if (stopped) return;
    noteStatus(payload.recording?.status);
    noteSegments(payload.segments, isSnapshot);
  };

  const startPolling = () => {
    if (stopped || pollTimer) return;
    handlers.onTransport('poll');
    let cursor: string | null = null;
    const tick = async () => {
      try {
        const after = cursor ? `&after=${encodeURIComponent(cursor)}` : '';
        const res = await spreixFetch(`/api/recordings/${recordingId}/live?poll=1${after}`, {
          cache: 'no-store',
        });
        if (stopped || !res.ok) return;
        const data = (await res.json()) as PollPayload;
        if (stopped) return;
        // The first poll is the whole feed (replace); later ones are only
        // what came after the cursor (merge).
        applyPayload({ recording: data.recording, segments: data.segments }, cursor === null);
        if (data.cursor) cursor = data.cursor;
        if (data.recording?.status && isLiveTerminalStatus(data.recording.status)) {
          finish(data.recording.status);
          return;
        }
        pauseIfIdle();
      } catch {
        /* transient network error — next tick retries */
      }
    };
    void tick();
    pollTimer = setInterval(tick, LIVE_POLL_MS);
  };

  const parse = <T>(event: Event): T | null => {
    try {
      return JSON.parse((event as MessageEvent).data) as T;
    } catch {
      return null; /* malformed frame — skip */
    }
  };

  // Spreix Local answers on its own scheme, which EventSource cannot open: poll there.
  if (isLocal()) {
    startPolling();
    return close;
  }
  try {
    source = new EventSource(`/api/recordings/${recordingId}/live`);
    handlers.onTransport('sse');

    source.addEventListener('snapshot', (e) => {
      const payload = parse<SSEPayload>(e);
      if (payload) applyPayload(payload, true);
      if (!stopped) handlers.onTransport('sse');
    });
    source.addEventListener('segments', (e) => {
      const payload = parse<SSEPayload>(e);
      if (payload) applyPayload(payload, false);
    });
    source.addEventListener('status', (e) => {
      if (!stopped) noteStatus(parse<SSEPayload>(e)?.status);
    });
    source.addEventListener('done', (e) => {
      if (!stopped) finish(parse<SSEPayload>(e)?.status);
    });
    source.addEventListener('error', () => {
      if (ended || stopped || !source) return;
      if (source.readyState === EVENT_SOURCE_CLOSED) {
        // The browser gave up reconnecting (fatal): poll instead.
        source.close();
        source = null;
        startPolling();
        return;
      }
      // CONNECTING: the connection ended (the server's cap, a proxy timeout)
      // and the browser is about to reconnect. That is where the idle budget
      // applies: a feed with nothing new does not open another connection.
      pauseIfIdle();
    });
  } catch {
    // EventSource constructor threw (very old runtime) — poll instead.
    startPolling();
  }

  return close;
}
