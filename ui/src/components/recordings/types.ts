import type { SourceQuoteView } from '@/lib/source-quote';

export type Tab = 'transcript' | 'summary' | 'tasks' | 'insights' | 'entities' | 'agents';

export interface SaveModalState {
  isOpen: boolean;
  itemType: 'task' | 'insight' | 'highlight';
  itemId: string;
  itemTitle: string;
  itemDescription?: string;
  initialPriority?: string;
  initialDueDate?: string;
  meetingContext?: {
    meetingTitle: string;
    timestamp?: number;
  };
}

export interface TranscriptSegment {
  id: string;
  speakerName: string;
  text: string;
  startTime: number;
  isFinal: boolean;
}

export interface Task {
  id: string;
  title: string;
  description?: string;
  ownerName?: string;
  priority: 'high' | 'medium' | 'low';
  dueDate?: string;
  timestamp?: number;
  /** Where the task came from (spec 002); null/absent renders nothing. */
  sourceQuote?: SourceQuoteView | null;
}

export interface Insight {
  id: string;
  type: string;
  content: string;
  severity: 'high' | 'medium' | 'low';
  /** Where the insight came from (spec 002); null/absent renders nothing. */
  sourceQuote?: SourceQuoteView | null;
}

export interface Entity {
  id: string;
  type: string;
  name: string;
  mentions?: unknown[];
}
