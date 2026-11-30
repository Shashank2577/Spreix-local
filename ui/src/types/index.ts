import type { RecordingStatus as PrismaRecordingStatus } from '@/types/prisma-enums';

// Recording types
export interface Recording {
  id: string;
  userId: string | null;
  organizationId: string | null;
  scheduledMeetingId: string | null;
  projectId: string | null;
  meetingUrl: string | null;
  platform: string | null;
  title: string | null;
  botName: string | null;
  startedAt: string | null;
  endedAt: string | null;
  durationSeconds: number | null;
  status: RecordingStatus;
  /** Why the bot never recorded (failed / not_admitted), when it says. */
  errorMessage?: string | null;
  /** How the meeting ended — the bot's completion_reason (lib/recording-end-reason.ts). */
  endReason?: string | null;
  failureStage?: string | null;
  exitCode?: number | null;
  storageProvider: string | null;
  storageBucket: string | null;
  storageKey: string | null;
  storageUrl: string | null;
  signedUrl: string | null;
  sourceUrl: string | null;
  fileSizeBytes: number | null;
  participantCount: number | null;
  participants: Participant[];
  liveTranscriptEnabled: boolean;
  /** bot | upload | url_import */
  source?: string;
  createdAt: string;
  updatedAt: string;
  // Relations
  analyses?: Analysis[];
  /** Recording-notice evidence (GET /api/recordings/[id]) — see lib/consent.ts. */
  consentNotices?: Array<{
    method: string;
    status: string;
    platform?: string | null;
    botName?: string | null;
    message: string;
    audienceCount?: number | null;
    error?: string | null;
    noticedAt: string;
  }>;
  project?: {
    id: string;
    name: string;
    color: string | null;
  };
}

// UI config for every recording status. The keys are checked against the
// Prisma RecordingStatus enum (the `satisfies` below): adding a status to the
// schema without configuring it here, or configuring one the schema does not
// have, is a type error — the two can no longer drift apart.
// Filters, badges, and API exclusions all derive from this.
interface RecordingStatusConfig {
  label: string;
  color: string;
  hiddenByDefault: boolean;
}

export const RECORDING_STATUS_CONFIG = {
  joining:      { label: 'Joining',      color: 'orange', hiddenByDefault: false },
  recording:    { label: 'Recording',    color: 'red',    hiddenByDefault: false },
  processing:   { label: 'Processing',   color: 'orange', hiddenByDefault: false },
  completed:    { label: 'Transcribed',  color: 'green',  hiddenByDefault: false },
  failed:       { label: 'Failed',       color: 'red',    hiddenByDefault: false },
  // Not hidden: a bot turned away at the door is a meeting the user needs to
  // find and send the bot to again (the retry lives on the recording page).
  not_admitted: { label: 'Not Admitted', color: 'red',    hiddenByDefault: false },
  deleted:      { label: 'Deleted',      color: 'zinc',   hiddenByDefault: true },
} as const satisfies Record<PrismaRecordingStatus, RecordingStatusConfig>;

export type RecordingStatus = keyof typeof RECORDING_STATUS_CONFIG;

// Statuses excluded from default "all" listing (API and client-side)
export const HIDDEN_STATUSES = Object.entries(RECORDING_STATUS_CONFIG)
  .filter(([, v]) => v.hiddenByDefault)
  .map(([k]) => k) as RecordingStatus[];

export interface Participant {
  name: string;
  email?: string;
  joinedAt?: string;
  leftAt?: string;
}

// Analysis types (InsightStream)
export interface Analysis {
  id: string;
  userId: string | null;
  recordingId: string | null;
  fileName: string | null;
  fileType: string | null;
  mode: 'quick' | 'deep';
  status: AnalysisStatus;
  createdAt: string;
  updatedAt: string;
  // Relations
  transcript?: Transcript;
  speakers?: Speaker[];
  entities?: Entity[];
  tasks?: AnalysisTask[];
  summary?: Summary;
  insights?: Insight[];
  highlights?: Highlight[];
  importantSegments?: ImportantSegment[];
}

export type AnalysisStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface Transcript {
  id: string;
  analysisId: string;
  fullText: string | null;
  durationSeconds: number | null;
  segments?: TranscriptSegment[];
}

export interface TranscriptSegment {
  id: string;
  transcriptId: string;
  speakerId: string | null;
  startTime: number;
  endTime: number;
  text: string;
  confidence: number | null;
  wordTimings?: WordTiming[];
  // Joined fields
  speakerLabel?: string;
  inferredName?: string;
  userRenamedTo?: string;
}

export interface WordTiming {
  word: string;
  start: number;
  end: number;
  confidence?: number;
}

export interface Speaker {
  id: string;
  analysisId: string;
  speakerLabel: string;
  inferredName: string | null;
  userRenamedTo: string | null;
  confidence: number | null;
}

export interface Entity {
  id: string;
  analysisId: string;
  type: EntityType;
  name: string;
  mentions: EntityMention[];
  metadata: Record<string, unknown>;
}

export type EntityType = 'person' | 'organization' | 'project' | 'topic' | 'technology';

export interface EntityMention {
  segmentId?: string;
  timestamp?: number;
  context?: string;
}

export interface AnalysisTask {
  id: string;
  analysisId: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  dueDateRaw: string | null;
  ownerEntityId: string | null;
  status: TaskStatus;
  priority: TaskPriority | null;
  confidence: number | null;
  mentionedAt: TaskMention[];
  relatedEntityIds: string[];
  // Joined fields
  ownerName?: string;
  ownerType?: string;
}

export type TaskStatus = 'pending' | 'in_progress' | 'completed';
export type TaskPriority = 'high' | 'medium' | 'low';

export interface TaskMention {
  timestamp?: number | null;
  quote?: string;
  /** Spec 002 (source quotes), written at intake; absent on legacy rows. */
  segmentId?: string | null;
  match?: 'found' | 'not_found';
  v?: 1;
}

export interface Summary {
  id: string;
  analysisId: string;
  executiveSummary: string | null;
  keyTopics: KeyTopic[];
  wordCount: number | null;
}

export interface KeyTopic {
  topic: string;
  importance: number;
  context?: string;
}

export interface Insight {
  id: string;
  analysisId: string;
  type: InsightType;
  content: string;
  severity: 'high' | 'medium' | 'low' | null;
  confidence: number | null;
  evidenceRefs: EvidenceRef[];
}

export type InsightType = 'risk' | 'opportunity' | 'decision' | 'blocker' | 'key_point' | 'agreement' | 'notetaker_mention';

export interface EvidenceRef {
  segmentId?: string | null;
  timestamp?: number | null;
  quote?: string;
  /** Spec 002 (source quotes), written at intake; absent on legacy rows. */
  match?: 'found' | 'not_found';
  v?: 1;
}

export interface Highlight {
  id: string;
  analysisId: string;
  type: HighlightType;
  content: string;
  participants: string[];
  timestamp: number | null;
  confidence: number | null;
}

export type HighlightType = 'decision' | 'commitment' | 'question' | 'key_point';

export interface ImportantSegment {
  id: string;
  analysisId: string;
  startTime: number;
  endTime: number;
  title: string;
  description: string | null;
  importanceScore: number | null;
}

// User & Organization
export interface User {
  id: string;
  organizationId: string | null;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  role: UserRole;
}

export type UserRole = 'owner' | 'admin' | 'member';

export interface Organization {
  id: string;
  name: string;
  slug: string;
  plan: 'starter' | 'pro' | 'enterprise';
}

// Scheduled Meetings
export interface ScheduledMeeting {
  id: string;
  userId: string;
  meetingUrl: string;
  platform: string | null;
  title: string | null;
  scheduledStart: string;
  scheduledEnd: string | null;
  autoJoin: boolean;
  botName: string | null;
  status: ScheduledMeetingStatus;
}

export type ScheduledMeetingStatus = 'scheduled' | 'queued' | 'joining' | 'recording' | 'completed' | 'failed' | 'cancelled';

// API Response types
export interface ApiResponse<T> {
  data: T;
  error?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

