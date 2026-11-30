import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${minutes}:${secs.toString().padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let unitIndex = 0;

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }

  return `${size.toFixed(1)} ${units[unitIndex]}`;
}

export function formatRelativeTime(date: Date | string): string {
  const now = new Date();
  const then = new Date(date);
  const diffMs = now.getTime() - then.getTime();
  const diffSecs = Math.floor(diffMs / 1000);
  const diffMins = Math.floor(diffSecs / 60);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSecs < 60) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;

  return then.toLocaleDateString();
}

export function getPlatformIcon(platform: string): string {
  switch (platform?.toLowerCase()) {
    case 'google':
      return '/icons/google-meet.svg';
    case 'microsoft':
      return '/icons/teams.svg';
    case 'zoom':
      return '/icons/zoom.svg';
    default:
      return '/icons/video.svg';
  }
}

export function getPlatformName(platform: string): string {
  switch (platform?.toLowerCase()) {
    case 'google':
      return 'Google Meet';
    case 'microsoft':
      return 'Microsoft Teams';
    case 'zoom':
      return 'Zoom';
    default:
      return 'Unknown';
  }
}

export function getStatusColor(status: string): string {
  switch (status?.toLowerCase()) {
    case 'recording':
      return 'text-red-500 bg-red-500/10';
    case 'processing':
      return 'text-yellow-500 bg-yellow-500/10';
    case 'completed':
      return 'text-green-500 bg-green-500/10';
    case 'failed':
      return 'text-red-500 bg-red-500/10';
    default:
      return 'text-zinc-500 bg-zinc-500/10';
  }
}

// ============================================
// UUID Validation Utilities
// ============================================

/**
 * UUID v4 regex pattern (most common in databases)
 */
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Branded type for type-safe UUIDs
 * Usage: const id: UUID = parseUUID(rawString);
 */
export type UUID = string & { readonly __brand: 'UUID' };

/**
 * Validates if a string is a valid UUID format
 * Returns true for valid UUIDs, false for demo/test IDs like 'demo-user-id'
 */
export function isValidUUID(str: string | null | undefined): str is string {
  if (!str) return false;
  return UUID_REGEX.test(str);
}

/**
 * Parse a string into a validated UUID type
 * Returns null if the string is not a valid UUID
 */
export function parseUUID(str: string | null | undefined): UUID | null {
  if (!isValidUUID(str)) return null;
  return str as UUID;
}

/**
 * Assert and cast a string to UUID, throwing if invalid
 * Use when you're confident the string is a valid UUID
 */
export function assertUUID(str: string | null | undefined, fieldName = 'ID'): UUID {
  if (!isValidUUID(str)) {
    throw new Error(`Invalid UUID format for ${fieldName}: ${str}`);
  }
  return str as UUID;
}

/**
 * Validate multiple UUIDs in an object
 * Returns an object with validation results
 */
export function validateUUIDs<T extends Record<string, string | null | undefined>>(
  obj: T,
  fields: (keyof T)[]
): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  for (const field of fields) {
    const value = obj[field];
    if (value !== null && value !== undefined && !isValidUUID(value)) {
      errors[field as string] = `Invalid UUID format for ${String(field)}`;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
