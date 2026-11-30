/**
 * The recording page's status pill. Every RecordingStatus gets a human label
 * from RECORDING_STATUS_CONFIG — the pill used to fall through to the raw enum
 * string, so a bot left in the waiting room showed "not_admitted".
 */

import { RECORDING_STATUS_CONFIG } from '@/types';

export type StatusPillTone = 'live' | 'warn' | 'positive' | 'danger' | 'neutral';

export interface StatusPill {
  label: string;
  tone: StatusPillTone;
  /** Animated dot: something is happening right now. */
  pulse: boolean;
}

export function recordingStatusPill(status: string, analysisStatus?: string | null): StatusPill {
  if (status === 'recording') return { label: 'Live', tone: 'live', pulse: true };
  if (status === 'processing' || analysisStatus === 'processing') {
    return { label: 'Processing', tone: 'warn', pulse: true };
  }
  const config =
    Object.hasOwn(RECORDING_STATUS_CONFIG, status)
      ? RECORDING_STATUS_CONFIG[status as keyof typeof RECORDING_STATUS_CONFIG]
      : null;
  if (!config) return { label: status, tone: 'neutral', pulse: false };
  if (status === 'completed') return { label: config.label, tone: 'positive', pulse: false };
  if (status === 'failed' || status === 'not_admitted') {
    return { label: config.label, tone: 'danger', pulse: false };
  }
  return { label: config.label, tone: 'neutral', pulse: false };
}
