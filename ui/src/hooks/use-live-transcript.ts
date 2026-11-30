'use client';

/**
 * useLiveTranscript (roadmap 23 · E3/E4) — shared by the v2 live page and the
 * v1 recording detail page.
 *
 * The transport (EventSource on GET /api/recordings/[id]/live, the `?poll=1`
 * fallback and the idle budget) lives in lib/live-transcript-client.ts; this
 * hook holds the React state. When the feed pauses because nothing happened
 * for LIVE_IDLE_LIMIT_MS (a recording stuck in `recording`), it reconnects
 * when the viewer comes back to the tab, or when `resume()` is called.
 */

import { useCallback, useEffect, useState } from 'react';
import type { LiveSegmentDTO } from '@/lib/live-transcript';
import { connectLiveTranscript, type LiveTransport } from '@/lib/live-transcript-client';

export type { LiveTransport };

export interface UseLiveTranscriptResult {
  segments: LiveSegmentDTO[];
  /** Recording.status as of the last event — null before the first snapshot. */
  status: string | null;
  /** True once the recording reached a terminal status (stream closed). */
  ended: boolean;
  transport: LiveTransport;
  /** Reconnects a feed that paused for inactivity. */
  resume: () => void;
}

function mergeSegments(
  current: LiveSegmentDTO[],
  incoming: LiveSegmentDTO[],
): LiveSegmentDTO[] {
  if (incoming.length === 0) return current;
  const byId = new Map(current.map((s) => [s.id, s]));
  for (const seg of incoming) byId.set(seg.id, seg);
  return Array.from(byId.values()).sort((a, b) => a.startTime - b.startTime);
}

export function useLiveTranscript(
  recordingId: string | null | undefined,
  options: { enabled?: boolean } = {},
): UseLiveTranscriptResult {
  const enabled = options.enabled ?? true;

  const [segments, setSegments] = useState<LiveSegmentDTO[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  const [transport, setTransport] = useState<LiveTransport>(enabled ? 'connecting' : 'idle');
  // Bumped to open a fresh connection after the feed paused.
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    if (!recordingId || !enabled) {
      setTransport('idle');
      return;
    }
    return connectLiveTranscript(recordingId, {
      // A snapshot replaces state (server truth); incremental events merge.
      onSegments: (incoming, replace) =>
        setSegments((prev) => mergeSegments(replace ? [] : prev, incoming)),
      onStatus: setStatus,
      onEnded: () => setEnded(true),
      onTransport: setTransport,
    });
  }, [recordingId, enabled, generation]);

  const resume = useCallback(() => {
    if (transport !== 'paused') return;
    setTransport('connecting');
    setGeneration((g) => g + 1);
  }, [transport]);

  // A paused feed picks up again when the viewer returns to the tab.
  useEffect(() => {
    if (transport !== 'paused') return;
    const onReturn = () => {
      if (document.visibilityState === 'visible') resume();
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [transport, resume]);

  return { segments, status, ended, transport, resume };
}
