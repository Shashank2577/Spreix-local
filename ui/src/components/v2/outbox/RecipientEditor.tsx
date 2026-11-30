'use client';

/**
 * RecipientEditor
 *
 * The recipients of an email draft as chips (spec 001 FR-015). Each chip shows
 * what the server knows about the address - External (outside the owner's
 * workspace) and Unsubscribed (will not be mailed) - and, after a delivery
 * attempt, what happened to it. While the draft is pending the owner can remove
 * an address or add one; with none left the inline "add a recipient" state
 * explains why Send is disabled.
 */

import { useState } from 'react';
import { X } from 'lucide-react';
import { Badge } from '@/components/ui/v2/badge';
import { Button } from '@/components/ui/v2/button';
import { Input } from '@/components/ui/v2/input';
import { validateRecipients } from '@/lib/outbox/recipients';
import type { DraftState } from './adapt';
import type { OutboxRecipient } from './types';

interface RecipientEditorProps {
  recipients: DraftState['recipients'];
  /** The server's view of each address (flags and delivery outcome), by email. */
  known: readonly OutboxRecipient[];
  editable: boolean;
  onChange: (next: DraftState['recipients']) => void;
}

export function RecipientEditor({ recipients, known, editable, onChange }: RecipientEditorProps) {
  const [entry, setEntry] = useState('');
  const [error, setError] = useState<string | null>(null);
  const byEmail = new Map(known.map((r) => [r.email.toLowerCase(), r]));

  function add() {
    const text = entry.trim();
    if (!text) return;
    const { valid } = validateRecipients([{ email: text }]);
    if (valid.length === 0) {
      setError('That is not a valid email address');
      return;
    }
    const email = valid[0].email;
    if (recipients.some((r) => r.email.toLowerCase() === email)) {
      setError('Already on the list');
      return;
    }
    setError(null);
    setEntry('');
    // A new address starts unflagged: the server computes External / Unsubscribed on the next save.
    onChange([...recipients, { email }]);
  }

  return (
    <div>
      {recipients.length === 0 ? (
        <p role="status" className="text-[13px] text-[var(--danger)]">
          No recipient — add one before sending
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5" aria-label="Recipients">
          {recipients.map((r) => {
            const info = byEmail.get(r.email.toLowerCase());
            const result = info?.result;
            return (
              <li
                key={r.email}
                className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-2)] px-3 py-1.5"
              >
                <span className="min-w-0 break-all text-[13px] text-[var(--ink-1)]">
                  {r.name ? `${r.name} ` : ''}
                  <span className={r.name ? 'text-[var(--ink-3)]' : ''}>{r.name ? `<${r.email}>` : r.email}</span>
                </span>
                {info?.external && <Badge variant="warn">External</Badge>}
                {(r.unsubscribed || info?.unsubscribed) && <Badge variant="default">Unsubscribed</Badge>}
                {result?.ok && <Badge variant="positive">Sent</Badge>}
                {result && !result.ok && result.skipped === 'unsubscribed' && (
                  <span className="text-[11px] text-[var(--ink-3)]">Skipped — unsubscribed</span>
                )}
                {result && !result.ok && !result.skipped && (
                  <span className="text-[11px] text-[var(--danger)]">Failed: {result.error ?? 'could not be sent'}</span>
                )}
                {editable && (
                  <button
                    type="button"
                    onClick={() => onChange(recipients.filter((x) => x.email !== r.email))}
                    aria-label={`Remove ${r.email}`}
                    className="ml-auto rounded p-0.5 text-[var(--ink-3)] hover:text-[var(--danger)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {editable && (
        <div className="mt-2">
          <div className="flex gap-2">
            <Input
              type="email"
              inputMode="email"
              value={entry}
              onChange={(e) => {
                setEntry(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  add();
                }
              }}
              placeholder="Add a recipient"
              aria-label="Add a recipient"
              aria-invalid={error ? true : undefined}
              className="h-8 text-[12px]"
            />
            <Button type="button" variant="secondary" size="sm" onClick={add} disabled={!entry.trim()}>
              Add
            </Button>
          </div>
          {error && (
            <p role="alert" className="mt-1 text-[11px] text-[var(--danger)]">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
