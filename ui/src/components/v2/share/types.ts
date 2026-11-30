/**
 * Type definitions for Share & Export features.
 */

/** Permission level for a person with access to a recording. */
export type SharePermission = 'view' | 'comment' | 'edit';

/** A person who has been granted access to a recording. */
export interface ShareAccessEntry {
  id: string;
  name: string;
  email: string;
  /** URL of the person's avatar image, if available. */
  avatarUrl?: string;
  permission: SharePermission;
}

/**
 * An active share link as the API lists it (metadata only: the server stores a
 * hash of the token, so the URL is not part of a listed link).
 */
export interface ShareLink {
  id: string;
  /** 0 = never expires; otherwise the number of days it was created for. */
  expiryDays: number;
  /** ISO-8601 timestamp after which the link stops working. Null = never. */
  expiresAt: string | null;
  createdAt: string;
}

/** Supported export formats. */
export type ExportFormatId = 'markdown' | 'pdf' | 'docx' | 'srt' | 'vtt' | 'json' | 'csv' | 'email';

/** Metadata for a single export format. */
export interface ExportFormat {
  id: ExportFormatId;
  label: string;
  description: string;
  /** File extension shown on the download button. Null for non-file formats. */
  fileExtension: string | null;
  /**
   * When true the export requires server-side generation and is not yet fully
   * implemented — the card renders with a "Coming soon" badge.
   */
  comingSoon?: boolean;
}
