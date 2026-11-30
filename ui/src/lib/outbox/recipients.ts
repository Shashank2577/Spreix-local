/**
 * Recipients of an agent's email draft (spec 001 FR-015) as pure functions, so
 * every rule is unit-testable without a database or a mail provider.
 *
 * The address rules are the recap email's (lib/email/recap-recipients.ts):
 * one definition of "a plausible mailbox" and of "inside the workspace" for
 * every email Spreix sends on a user's behalf.
 */

import {
  normalizeEmail,
  internalDomainsFor,
  isInternalEmail,
} from '@/lib/email/recap-recipients';

export interface DraftRecipient {
  email: string;
  name?: string;
  /** Computed by the server (withExternalFlags); a client-supplied value is ignored. */
  external?: boolean;
}

/** More than this and a draft is a mailing list, not a follow-up. */
export const MAX_DRAFT_RECIPIENTS = 50;

/** Splits a legacy `payload.to` ("a@x.com; b@y.com") into valid and invalid entries. */
export function parseRecipientString(raw: unknown): { valid: string[]; invalid: string[] } {
  if (typeof raw !== 'string') return { valid: [], invalid: [] };
  const valid: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(/[;,]/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const email = normalizeEmail(trimmed);
    if (!email) {
      invalid.push(trimmed);
    } else if (!seen.has(email)) {
      seen.add(email);
      valid.push(email);
    }
  }
  return { valid, invalid };
}

/** Normalises and dedupes (case-insensitively, first entry wins); invalid entries are returned apart. */
export function validateRecipients(
  list: ReadonlyArray<{ email?: unknown; name?: unknown }>,
): { valid: DraftRecipient[]; invalid: string[] } {
  const valid: DraftRecipient[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    if (!entry || typeof entry.email !== 'string') continue;
    const email = normalizeEmail(entry.email);
    if (!email) {
      invalid.push(entry.email.trim());
      continue;
    }
    if (seen.has(email)) continue;
    seen.add(email);
    const name = typeof entry.name === 'string' ? entry.name.trim().slice(0, 255) : '';
    valid.push({ email, ...(name ? { name } : {}) });
  }
  return { valid, invalid };
}

/**
 * The recipients stored on a draft: `payload.recipients` when present (even if
 * empty: the owner may have removed everyone), else the legacy comma-joined
 * `payload.to` written before drafts had a recipient list.
 */
export function recipientsFromPayload(payload: unknown): DraftRecipient[] {
  const p = (payload ?? {}) as { recipients?: unknown; to?: unknown };
  if (Array.isArray(p.recipients)) {
    return validateRecipients(p.recipients as Array<{ email?: unknown; name?: unknown }>).valid;
  }
  if ('recipients' in p && p.recipients !== undefined && p.recipients !== null) return [];
  return parseRecipientString(p.to).valid.map((email) => ({ email }));
}

/** Everyone in the meeting with a valid address, minus the owner. */
export function defaultRecipients(
  participants: ReadonlyArray<{ email?: string | null; name?: string | null }>,
  ownerEmail: string,
): DraftRecipient[] {
  const owner = normalizeEmail(ownerEmail);
  return validateRecipients(
    participants.map((p) => ({ email: p.email ?? undefined, name: p.name ?? undefined })),
  ).valid.filter((r) => r.email !== owner);
}

export interface ExternalContext {
  domains: Set<string>;
  emails: Set<string>;
}

/**
 * What counts as inside the owner's workspace: the owner's own domain and the
 * domain of every current organization member (public mail domains never count
 * as a domain, only the exact member addresses do).
 */
export function externalContext(ownerEmail: string, memberEmails: ReadonlyArray<string>): ExternalContext {
  const domains = internalDomainsFor(ownerEmail, []);
  const emails = new Set<string>();
  for (const raw of [ownerEmail, ...memberEmails]) {
    const email = normalizeEmail(raw);
    if (!email) continue;
    emails.add(email);
    for (const d of internalDomainsFor(email, [])) domains.add(d);
  }
  return { domains, emails };
}

export function isExternalRecipient(email: string, ctx: ExternalContext): boolean {
  return !isInternalEmail(email.toLowerCase(), ctx.domains, ctx.emails);
}

export function withExternalFlags(recipients: ReadonlyArray<DraftRecipient>, ctx: ExternalContext): DraftRecipient[] {
  return recipients.map((r) => ({
    email: r.email,
    ...(r.name ? { name: r.name } : {}),
    external: isExternalRecipient(r.email, ctx),
  }));
}

/** `payload.to`, kept as a mirror for readers written before the recipient list. */
export function legacyToString(recipients: ReadonlyArray<{ email: string }>): string {
  return recipients.map((r) => r.email).join(',');
}

/**
 * Entries of a stored draft that are not email addresses (for example a model
 * that wrote "John" as the recipient). Delivery refuses the draft naming them
 * rather than quietly mailing fewer people than the owner approved.
 */
export function invalidRecipients(payload: unknown): string[] {
  const p = (payload ?? {}) as { recipients?: unknown; to?: unknown };
  if (Array.isArray(p.recipients)) {
    return validateRecipients(p.recipients as Array<{ email?: unknown; name?: unknown }>).invalid;
  }
  return parseRecipientString(p.to).invalid;
}
