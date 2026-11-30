/**
 * Calendar domain types for V2 Calendar page.
 */

export type MeetingStatus = 'scheduled' | 'live' | 'completed' | 'cancelled';

export type MeetingPlatform = 'google_meet' | 'zoom' | 'teams' | 'other';

export interface CalendarAttendee {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  startAt: string; // ISO-8601
  endAt: string;   // ISO-8601
  status: MeetingStatus;
  platform?: MeetingPlatform;
  meetingUrl?: string;
  attendees: CalendarAttendee[];
  /** ID of a linked recording (if the meeting has been recorded) */
  recordingId?: string;
  /** Whether Spreix is set to auto-join/auto-record */
  autoRecord?: boolean;
}

export type CalendarView = 'month' | 'week' | 'day';
