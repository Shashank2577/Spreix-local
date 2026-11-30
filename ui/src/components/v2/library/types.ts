import type { Participant, RecordingStatus } from '@/types';

/**
 * Shape used by library list components.
 * Extends the Recording type with eagerly-loaded aggregate counts that
 * the backend plans to add to GET /api/recordings (see 04-backend-gaps.md §Library).
 *
 * Until the backend surfaces them, decisionCount / actionCount / riskCount
 * will be undefined and the badges simply won't render.
 */
export interface RecordingListItem {
  id: string;
  title: string | null;
  platform: string | null;
  startedAt: string | null;
  endedAt: string | null;
  durationSeconds: number | null;
  status: RecordingStatus;
  participantCount: number | null;
  participants: Participant[];
  projectId: string | null;
  project?: {
    id: string;
    name: string;
    color: string | null;
  };

  /** Eagerly loaded from Analysis → decision/action/risk counts.
   *  TODO: backend to expose these in GET /api/recordings response. */
  decisionCount?: number;
  actionCount?: number;
  riskCount?: number;
}
