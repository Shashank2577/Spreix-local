/**
 * Types for V2 Settings — Slice 4
 */

export type SettingsSection =
  | 'profile'
  | 'notifications'
  | 'integrations'
  | 'calendar'
  | 'api'
  | 'apiDocs'
  | 'apiCosts'
  | 'webhooks'
  | 'mcp'
  | 'billing'
  | 'team'
  | 'featureFlags'
  | 'vocabulary'
  | 'privacy'
  | 'auditLog';

export interface UserSettings {
  displayName: string;
  email: string; // read-only, from Clerk
  avatarUrl: string | null;
  notifications: NotificationPrefs;
}

export interface NotificationPrefs {
  email: boolean;
  recordingComplete: boolean;
  meetingReminders: boolean;
  // Also email the recap to the other people in the meeting (each gets their
  // own message). On by default; the organization's recap policy can narrow it.
  emailParticipants: boolean;
}

export type IntegrationId =
  | 'google_calendar'
  | 'slack'
  | 'linear'
  | 'notion'
  | 'microsoft_teams'
  | 'zoom';

export interface IntegrationStatus {
  id: IntegrationId;
  name: string;
  color: string;
  initial: string;
  connected: boolean;
  connectedAt?: string;
}

export type TeamMemberRole = 'owner' | 'admin' | 'member' | 'viewer';

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: TeamMemberRole;
  avatarUrl: string | null;
  joinedAt: string;
}
