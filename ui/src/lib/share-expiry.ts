/**
 * Client-safe display helper for share/clip link expiry (no server imports —
 * the share-token module itself pulls in node:crypto).
 */

/** Smallest and largest lifetime, in days, the server accepts for a share link (0 means never). */
export const SHARE_EXPIRY_MIN_DAYS = 1;
// Mirrors MAX_EXPIRY_DAYS in lib/share-token.ts, which this client-safe module
// cannot import (it pulls in node:crypto). share-expiry.test.ts compares them.
export const SHARE_EXPIRY_MAX_DAYS = 365;

/** Convenience chips; choosing one sets the same field a typed number sets. */
export const SHARE_EXPIRY_QUICK_PICKS: ReadonlyArray<number> = [1, 7, 14, 30, 90];

export const SHARE_EXPIRY_RANGE_MESSAGE = `Choose a whole number of days from ${SHARE_EXPIRY_MIN_DAYS} to ${SHARE_EXPIRY_MAX_DAYS}, or Never expires.`;

/**
 * Validate what a person typed (or picked) as a link lifetime. `'never'` is
 * `days: 0`, the server's code for no expiry. Anything that is not a whole
 * number of days in range is refused here, before a request is made.
 */
export function parseShareExpiryInput(
  raw: string | number | 'never',
): { ok: true; days: number } | { ok: false; message: string } {
  if (raw === 'never') return { ok: true, days: 0 };
  const text = typeof raw === 'number' ? String(raw) : raw.trim();
  if (/^\d+$/.test(text)) {
    const days = Number(text);
    if (days >= SHARE_EXPIRY_MIN_DAYS && days <= SHARE_EXPIRY_MAX_DAYS) return { ok: true, days };
  }
  return { ok: false, message: SHARE_EXPIRY_RANGE_MESSAGE };
}

/** What the picker holds while a person is typing: the text, and whether "Never expires" is ticked. */
export interface ShareExpiryDraft {
  raw: string;
  never: boolean;
}

export const DEFAULT_SHARE_EXPIRY_DRAFT: ShareExpiryDraft = { raw: '7', never: false };

export function parseShareExpiryDraft(draft: ShareExpiryDraft) {
  return parseShareExpiryInput(draft.never ? 'never' : draft.raw);
}

/** The exact day a link stops working, in the viewer's locale; null = never. */
export function formatExpiryDate(expiresAt: string | null, locale?: string): string {
  if (expiresAt === null) return 'Never expires';
  const day = new Date(expiresAt).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  return `Expires ${day}`;
}

/** "Never expires" / "Expired" / "Expires in N days" for an ISO expiry (null = never). */
export function formatLinkExpiry(expiresAt: string | null, now: number = Date.now()): string {
  if (expiresAt === null) return 'Never expires';
  const days = Math.ceil((new Date(expiresAt).getTime() - now) / 86_400_000);
  if (days <= 0) return 'Expired';
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Expiry choices offered when creating a clip link (0 = never). Server default is 30. */
export const CLIP_EXPIRY_OPTIONS: ReadonlyArray<{ label: string; value: number }> = [
  { label: '7 days', value: 7 },
  { label: '30 days', value: 30 },
  { label: 'Never', value: 0 },
];
