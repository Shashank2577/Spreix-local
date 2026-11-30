/**
 * Barrel export for v2/analytics components.
 */
export { PeriodSelector } from './PeriodSelector';
export { StatsOverview } from './StatsOverview';
export { SpeakerBreakdown } from './SpeakerBreakdown';
export { TopicTrends } from './TopicTrends';
// MeetingActivityChart / ActionItemsChart are deliberately NOT re-exported:
// they pull in recharts, so pages load them with next/dynamic by path.
export type {
  AnalyticsPeriod,
  MeetingStats,
  SpeakerStats,
  TopicTrend,
  ActivityDataPoint,
} from './types';
