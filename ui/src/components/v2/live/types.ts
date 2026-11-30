/**
 * Types for the v2 Live Meeting page.
 */

export interface LiveParticipant {
  id: string;
  name: string;
  /** Single uppercase letter used for avatar fallback */
  initials: string;
  /** Hex color for the avatar background */
  color: string;
  /** Whether this participant is currently speaking */
  isSpeaking: boolean;
  /** Total speaking time in seconds */
  speakingSeconds: number;
  /** Speaking share 0-100 */
  speakingPercent: number;
}

export interface TranscriptSegment {
  id: string;
  /** Display timestamp, e.g. "1:12:43" */
  timestamp: string;
  /** Wall-clock seconds from meeting start — used for ordering */
  offsetSeconds: number;
  speakerId: string;
  speakerName: string;
  speakerInitials: string;
  speakerColor: string;
  text: string;
  /** True while the segment is still being transcribed (shows blinking cursor) */
  isPending?: boolean;
}

export type InsightKind = 'decision' | 'action_item' | 'question' | 'blocker';

export interface LiveInsight {
  id: string;
  kind: InsightKind;
  /** Short headline */
  title: string;
  /** Optional longer body */
  body?: string;
  /** Display timestamp when insight was detected */
  detectedAt: string;
}

export interface LiveMeeting {
  id: string;
  title: string;
  /** e.g. "Google Meet" */
  platform: string;
  /** ISO string when recording started */
  startedAt: string;
  status: 'live' | 'paused' | 'ended';
  participants: LiveParticipant[];
  transcriptSegments: TranscriptSegment[];
  insights: LiveInsight[];
}
