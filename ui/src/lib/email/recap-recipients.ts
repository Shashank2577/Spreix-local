/**
 * Who, exactly, gets a meeting's recap — as a pure function so every rule is
 * unit-testable without a database or a mail provider.
 *
 * Inputs are CANDIDATES: addresses with a source (calendar attendee, the
 * organizer, a transcript participant whose email is known, or one the owner
 * added by hand). Output is the deduped list to email plus, for everything
 * dropped, the reason — the recording page shows that to the owner so a
 * missing recipient is explained, not silent.
 *
 * The meeting OWNER is never in this list; the sender handles the owner
 * separately (their own notification preferences decide whether they get a
 * copy, and their copy has no unsubscribe).
 */

export type RecipientSource = 'owner' | 'calendar' | 'organizer' | 'participant' | 'manual';

export type SkipReason =
  | 'invalid'
  | 'role_address'
  | 'resource'
  /** A group / distribution list the provider flagged: one address, unknown members. */
  | 'group'
  | 'bot'
  | 'declined'
  | 'low_confidence'
  | 'policy'
  | 'owner_opted_out'
  | 'no_calendar'
  | 'external'
  | 'suppressed'
  | 'over_limit'
  /** Another Spreix user's recording of this same meeting already claimed this person. */
  | 'duplicate'
  /** The meeting ended too long ago for an automatic recap. */
  | 'too_old'
  /** Hand-added address that was not on the meeting and is not in the workspace. */
  | 'not_in_meeting'
  /** Hand re-send to an address that was mailed a moment ago. */
  | 'cooldown';

export interface RecipientCandidate {
  email: string | null | undefined;
  name?: string | null;
  source: Exclude<RecipientSource, 'owner'>;
  /** A room / equipment calendar, flagged by the calendar provider. */
  isResource?: boolean;
  /** A group or distribution list, flagged by the calendar provider. */
  isGroup?: boolean;
  /** Declined the invitation, per the calendar provider. */
  declined?: boolean;
  /** Participant email we are not confident belongs to that person (see isTrustedParticipantEmail). */
  untrusted?: boolean;
}

export interface Recipient {
  email: string;
  name: string | null;
  source: Exclude<RecipientSource, 'owner'>;
}

export interface SkippedRecipient {
  email: string;
  reason: SkipReason;
}

export type RecapRecipientModeInput = 'all_participants' | 'internal_only' | 'owner_only';

export interface BuildRecipientsInput {
  ownerEmail: string;
  candidates: RecipientCandidate[];
  mode: RecapRecipientModeInput;
  /** The owner's own opt-out of emailing other people. */
  ownerOptedOut: boolean;
  /** Whether the meeting came from a calendar event (false for a pasted link). */
  hasCalendar: boolean;
  /** Names the notetaker bot appears under — a participant with one of these names is the bot. */
  botNames: string[];
  /** Addresses that must never be mailed (the sender address itself). */
  excludeEmails: string[];
  /** Lowercase domains that count as inside the organization (internal_only). */
  internalDomains: Set<string>;
  /** Lowercase addresses that count as inside the organization (members). */
  internalEmails: Set<string>;
  /** Addresses that unsubscribed from Spreix recaps (global: any host). */
  suppressed: Set<string>;
  /** Cap on automatically-chosen recipients; a webinar must not mail hundreds. */
  maxAutoRecipients: number;
}

/** Higher wins when one address appears from several sources. */
const SOURCE_RANK: Record<Exclude<RecipientSource, 'owner'>, number> = {
  manual: 4,
  organizer: 3,
  calendar: 2,
  participant: 1,
};

const EMAIL_SHAPE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

/** Trimmed, lowercased address, or null when it is not a plausible single mailbox. */
export function normalizeEmail(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  if (email.length === 0 || email.length > 254) return null;
  if (!EMAIL_SHAPE.test(email)) return null;
  const [local] = email.split('@');
  if (local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return null;
  return email;
}

const ROLE_LOCAL_PARTS = new Set([
  'noreply',
  'no-reply',
  'no_reply',
  'donotreply',
  'do-not-reply',
  'do_not_reply',
  'mailer-daemon',
  'postmaster',
  'bounce',
  'bounces',
  'abuse',
  'root',
  'daemon',
  'notifications',
  'notification',
  'calendar',
  'meetings',
  'scheduler',
  'unsubscribe',
]);

/** Google's resource / group calendars and Teams / Webex meeting-service addresses are not people. */
const NON_PERSON_DOMAINS = [
  'resource.calendar.google.com',
  'group.calendar.google.com',
  'group.v.calendar.google.com',
  'import.calendar.google.com',
];

/** Obviously not a person: a no-reply / role mailbox or a calendar resource. */
export function isRoleOrResourceAddress(email: string): 'role_address' | 'resource' | null {
  const [local, domain] = email.split('@');
  if (!domain) return 'role_address';
  if (NON_PERSON_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) return 'resource';
  const bare = local.split('+')[0];
  if (ROLE_LOCAL_PARTS.has(bare)) return 'role_address';
  if (/^(no[-_.]?reply|do[-_.]?not[-_.]?reply)/.test(bare)) return 'role_address';
  return null;
}

const PUBLIC_MAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'ymail.com',
  'icloud.com',
  'me.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'gmx.com',
  'zoho.com',
]);

export function emailDomain(email: string): string {
  return email.slice(email.lastIndexOf('@') + 1).toLowerCase();
}

/**
 * The domains that count as "inside" an organization: the owner's own domain
 * (unless it is a public mail provider, where one domain is a million
 * strangers) and any domains the org lists in `allowedDomains`.
 */
export function internalDomainsFor(ownerEmail: string, allowedDomains: unknown): Set<string> {
  const domains = new Set<string>();
  const ownerDomain = emailDomain(ownerEmail);
  if (!PUBLIC_MAIL_DOMAINS.has(ownerDomain)) domains.add(ownerDomain);
  if (Array.isArray(allowedDomains)) {
    for (const d of allowedDomains) {
      if (typeof d !== 'string') continue;
      const domain = d.trim().toLowerCase().replace(/^@/, '');
      if (domain && !PUBLIC_MAIL_DOMAINS.has(domain)) domains.add(domain);
    }
  }
  return domains;
}

export function isInternalEmail(email: string, domains: Set<string>, members: Set<string>): boolean {
  return members.has(email) || domains.has(emailDomain(email));
}

/**
 * A transcript participant's email is trustworthy enough to mail when it came
 * from the calendar (or the owner typed it), was verified, or was matched with
 * high confidence. A low-confidence inferred address stays out: mailing the
 * wrong person a meeting summary is worse than mailing one fewer.
 */
export function isTrustedParticipantEmail(p: {
  source: string;
  verified: boolean;
  confidence: number | null;
}): boolean {
  return p.source === 'calendar' || p.source === 'manual' || p.verified || (p.confidence ?? 0) >= 0.8;
}

export function buildRecapRecipients(input: BuildRecipientsInput): {
  recipients: Recipient[];
  skipped: SkippedRecipient[];
} {
  const ownerEmail = normalizeEmail(input.ownerEmail) ?? input.ownerEmail.toLowerCase();
  const botNames = new Set(input.botNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
  const excluded = new Set(input.excludeEmails.map((e) => e.toLowerCase()));

  // Merge duplicates first so one person with three sources is judged once, as
  // their strongest source (an owner-added address beats an inferred one).
  const merged = new Map<string, RecipientCandidate & { email: string }>();
  const skipped: SkippedRecipient[] = [];
  const skip = (email: string, reason: SkipReason) => {
    if (!skipped.some((s) => s.email === email)) skipped.push({ email, reason });
  };

  for (const c of input.candidates) {
    const email = normalizeEmail(c.email);
    if (!email) {
      if (typeof c.email === 'string' && c.email.trim()) skip(c.email.trim().toLowerCase(), 'invalid');
      continue;
    }
    if (email === ownerEmail) continue;
    const prior = merged.get(email);
    if (!prior) {
      merged.set(email, { ...c, email });
      continue;
    }
    const stronger = SOURCE_RANK[c.source] > SOURCE_RANK[prior.source] ? c : prior;
    merged.set(email, {
      ...stronger,
      email,
      name: stronger.name || prior.name || c.name,
      // A flag survives only if every source agrees: one trusted source clears "untrusted".
      untrusted: !!(prior.untrusted && c.untrusted),
      declined: !!(prior.declined && c.declined),
      isResource: !!(prior.isResource || c.isResource),
      // A group stays a group whichever source names it: mailing it reaches
      // people nobody chose, and an owner-typed copy of the address is no exception.
      isGroup: !!(prior.isGroup || c.isGroup),
    });
  }

  const recipients: Recipient[] = [];
  let autoCount = 0;

  for (const c of merged.values()) {
    const { email } = c;
    const manual = c.source === 'manual';

    const roleOrResource = isRoleOrResourceAddress(email);
    if (roleOrResource) {
      skip(email, roleOrResource);
      continue;
    }
    if (c.isResource) {
      skip(email, 'resource');
      continue;
    }
    if (c.isGroup) {
      skip(email, 'group');
      continue;
    }
    if (excluded.has(email) || (c.name && botNames.has(c.name.trim().toLowerCase()))) {
      skip(email, 'bot');
      continue;
    }
    if (input.suppressed.has(email)) {
      skip(email, 'suppressed');
      continue;
    }

    // The organization's policy is a hard limit, even for addresses the owner typed in.
    if (input.mode === 'owner_only') {
      skip(email, 'policy');
      continue;
    }
    if (input.mode === 'internal_only' && !isInternalEmail(email, input.internalDomains, input.internalEmails)) {
      skip(email, 'external');
      continue;
    }

    if (!manual) {
      if (input.ownerOptedOut) {
        skip(email, 'owner_opted_out');
        continue;
      }
      if (!input.hasCalendar) {
        skip(email, 'no_calendar');
        continue;
      }
      if (c.declined) {
        skip(email, 'declined');
        continue;
      }
      if (c.untrusted) {
        skip(email, 'low_confidence');
        continue;
      }
      if (autoCount >= input.maxAutoRecipients) {
        skip(email, 'over_limit');
        continue;
      }
      autoCount += 1;
    }

    recipients.push({ email, name: c.name?.trim() || null, source: c.source });
  }

  return { recipients, skipped };
}
