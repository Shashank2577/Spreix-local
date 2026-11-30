'use client';

/**
 * What clicking a source does on the recording page (spec 003 FR-010, FR-011,
 * landing claim `answers-open-the-moment`): the player moves to the cited moment,
 * the transcript opens on the cited line, which is marked and scrolled into view.
 * The same line is marked for a citation LINK (`?seg=`) on load. Pulled out of
 * the page so the behaviour is one piece of code that can be rendered and tested
 * without the page's data fetching.
 */

import { useCallback, useMemo, useState } from 'react';
import type { GroundedCitation } from '@/lib/grounding/types';
import { citationTarget } from './format';

export interface CitationJumpOptions {
  /** `?seg=` from the URL: a cited line on load. */
  linkedSegmentId: string | null;
  /** The lines of the transcript; an id that is not one of them is ignored (a stale or foreign link). */
  transcript: ReadonlyArray<{ id: string }>;
  /** Move the player to a moment, in seconds. */
  seekTo: (seconds: number) => void;
  /** Show the transcript, where the cited line is. */
  openTranscript: () => void;
  /** The chat drawer has served its purpose. */
  closeChat: () => void;
}

export function useCitationJump({ linkedSegmentId, transcript, seekTo, openTranscript, closeChat }: CitationJumpOptions) {
  const [clicked, setClicked] = useState<{ segmentId: string | null; nonce: number } | null>(null);

  const onCitationClick = useCallback(
    (citation: GroundedCitation) => {
      const { seconds, segmentId } = citationTarget(citation);
      if (seconds !== null) seekTo(seconds);
      setClicked((prev) => ({ segmentId, nonce: (prev?.nonce ?? 0) + 1 }));
      if (segmentId) openTranscript();
      closeChat();
    },
    [seekTo, openTranscript, closeChat],
  );

  // The cited line: from a clicked source, else from `?seg=`.
  const citedSegmentId = useMemo(() => {
    const wanted = clicked ? clicked.segmentId : linkedSegmentId;
    return wanted && transcript.some((line) => line.id === wanted) ? wanted : null;
  }, [clicked, linkedSegmentId, transcript]);

  /** Changes on every click, so clicking the same source again scrolls back to its line. */
  const citeNonce = clicked?.nonce ?? 0;

  return { onCitationClick, citedSegmentId, citeNonce };
}
