/**
 * v2 Recording detail — component barrel.
 * Slice 1.
 */
export { RecordingHeader } from './RecordingHeader';
export { MediaPlayer } from './MediaPlayer';
export { SpeakerTimeline } from './SpeakerTimeline';
export type { SpeakerTimelineEntry } from './SpeakerTimeline';
export { speakerColor } from './SpeakerTimeline';
export { TranscriptPanel, TranscriptPanelSkeleton } from './TranscriptPanel';
export type { TranscriptLine } from './TranscriptPanel';
export { InsightsPanel, InsightsPanelSkeleton } from './InsightsPanel';
export type { InsightItem } from './InsightsPanel';
export { ActionItemsPanel, ActionItemsPanelSkeleton } from './ActionItemsPanel';
export type { ActionItem } from './ActionItemsPanel';
export { RecordingTabs, RECORDING_TAB_LABELS } from './RecordingTabs';
export type { RecordingTab } from './RecordingTabs';
export { RecordingThreadsPanel } from './RecordingThreadsPanel';
export { AskCard } from './AskCard';
export { Filmstrip } from './Filmstrip';
export type { VisualFrame } from './Filmstrip';
export { TalkTimeBar } from './TalkTimeBar';
export { ClipDialog, formatClock, parseClock } from './ClipDialog';
export { ChapterList, KeyTopicsList, RecapGroups } from './RecapSections';
export * from './recap-helpers';
