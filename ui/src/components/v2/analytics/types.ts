/**
 * Analytics domain types for V2.
 * All interfaces here correspond to the shape returned by GET /api/analytics?period=
 */

export type { AnalyticsPeriod } from '@/lib/analytics/period';

export interface CustomDateRange {
  from: Date;
  to: Date;
}

/** Aggregate stats for the selected period */
export interface MeetingStats {
  totalMeetings: number;
  totalHours: number;
  actionItemsCreated: number;
  actionItemsCompleted: number;
  decisionsCaptures: number;
  /** Deltas vs prior comparable period (positive = up, negative = down) */
  deltasMeetings: number;
  deltasHours: number;
  deltasActionItems: number;
  deltasDecisions: number;
}

/** Talk-time data for a single speaker */
export interface SpeakerStats {
  id: string;
  name: string;
  initials: string;
  /** 0-100 */
  talkPercent: number;
  totalMinutes: number;
  /** Hex or CSS color for avatar */
  avatarColor: string;
}

/** A single keyword / topic occurrence cluster */
export interface TopicTrend {
  label: string;
  count: number;
  /** 'up' | 'down' | 'flat' */
  trend: 'up' | 'down' | 'flat';
}

/** One data point for the activity / action-items charts */
export interface ActivityDataPoint {
  /** ISO date string, e.g. "2026-05-10" */
  date: string;
  /** Human-readable x-axis label */
  label: string;
  meetings?: number;
  /** Action items created in this bucket */
  created?: number;
  /** Action items completed in this bucket */
  completed?: number;
}
