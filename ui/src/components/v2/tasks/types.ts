/**
 * Type definitions for the Tasks feature (V2).
 */

export type TaskStatus = 'open' | 'in_progress' | 'done' | 'overdue';

export type TaskPriority = 'high' | 'medium' | 'low';

export interface TaskAssignee {
  id: string;
  name: string;
  initials: string;
  avatarUrl?: string;
  colour?: string;
}

export interface Task {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignee?: TaskAssignee;
  /** ISO timestamp */
  dueDate?: string;
  /** The recording or thread this task was extracted from */
  sourceRecordingId?: string;
  sourceRecordingTitle?: string;
  /** Project this task belongs to */
  projectId?: string;
  projectName?: string;
  /** Integration sync destinations */
  syncedTo?: Array<'linear' | 'notion' | 'jira' | 'asana'>;
  /** ISO timestamp of creation */
  createdAt: string;
  /** ISO timestamp of last update */
  updatedAt: string;
}
