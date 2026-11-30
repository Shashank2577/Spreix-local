import type { SpeakerItem } from './types';

/** Same precedence the whole product uses: userRenamedTo → inferredName → label. */
export function speakerDisplayName(s: Pick<SpeakerItem, 'userRenamedTo' | 'inferredName' | 'label'>): string {
  return s.userRenamedTo?.trim() || s.inferredName?.trim() || s.label;
}

export function formatTalkTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : m > 0 ? `${m}m ${s.toString().padStart(2, '0')}s` : `${s}s`;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Mirrors the server: name 1–255 after trim; email optional, ≤255, plausible shape. Returns an error text or null. */
export function validateNewPerson(name: string, email: string): string | null {
  const n = name.trim();
  if (!n) return 'Enter a name.';
  if (n.length > 255) return 'The name is too long (255 characters at most).';
  const e = email.trim();
  if (e && (e.length > 255 || !EMAIL.test(e))) return 'That email address does not look right. Leave it empty if you do not have one.';
  return null;
}
