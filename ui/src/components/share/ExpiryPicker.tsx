'use client';

/**
 * Share-link expiry picker, shared by every screen that creates a link (the v2
 * Share dialog, the v2 Share page and the legacy dashboard modal), so the three
 * cannot offer different ranges again. Any whole number of days from 1 to 365,
 * or never; quick picks are only shortcuts for the same field.
 *
 * The picker is controlled by a draft ({ raw, never }) rather than a number so
 * a half-typed or invalid entry has somewhere to live. Callers run
 * `parseShareExpiryDraft(draft)` and disable their Create button unless it is
 * ok; the message under the field comes from the same parser.
 *
 * Colours use the v2 tokens with neutral fallbacks, so it also renders on the
 * legacy dashboard where those tokens are not defined.
 */

import {
  SHARE_EXPIRY_MAX_DAYS,
  SHARE_EXPIRY_MIN_DAYS,
  SHARE_EXPIRY_QUICK_PICKS,
  parseShareExpiryDraft,
  type ShareExpiryDraft,
} from '@/lib/share-expiry';

interface ExpiryPickerProps {
  value: ShareExpiryDraft;
  onChange: (next: ShareExpiryDraft) => void;
  disabled?: boolean;
  /** Keeps element ids unique when two pickers are on one page. */
  idPrefix: string;
}

const chip = 'rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50';
const chipOn = 'border-[var(--accent,#4f46e5)] bg-[var(--surface-2,#eef2ff)] text-[var(--ink-1,#18181b)]';
const chipOff = 'border-[var(--line,#e4e4e7)] bg-transparent text-[var(--ink-3,#52525b)] hover:text-[var(--ink-1,#18181b)]';

export function ExpiryPicker({ value, onChange, disabled = false, idPrefix }: ExpiryPickerProps) {
  const parsed = parseShareExpiryDraft(value);
  const daysId = `${idPrefix}-days`;
  const neverId = `${idPrefix}-never`;
  const errorId = `${idPrefix}-error`;

  return (
    <div role="group" aria-label="Link expiry" className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {SHARE_EXPIRY_QUICK_PICKS.map((days) => {
          const pressed = !value.never && value.raw === String(days);
          return (
            <button
              key={days}
              type="button"
              disabled={disabled}
              aria-pressed={pressed}
              onClick={() => onChange({ raw: String(days), never: false })}
              className={`${chip} ${pressed ? chipOn : chipOff}`}
            >
              {days === 1 ? '1 day' : `${days} days`}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2">
          <input
            id={daysId}
            type="number"
            inputMode="numeric"
            min={SHARE_EXPIRY_MIN_DAYS}
            max={SHARE_EXPIRY_MAX_DAYS}
            step={1}
            value={value.raw}
            disabled={disabled || value.never}
            aria-label="Days until the link expires"
            aria-invalid={!parsed.ok}
            aria-describedby={parsed.ok ? undefined : errorId}
            onChange={(e) => onChange({ raw: e.target.value, never: false })}
            className="w-20 rounded-md border border-[var(--line,#e4e4e7)] bg-[var(--surface-0,#fff)] px-2 py-1 text-sm text-[var(--ink-1,#18181b)] disabled:opacity-50"
          />
          <span className="text-xs text-[var(--ink-3,#52525b)]" aria-hidden="true">
            days
          </span>
        </div>

        <label htmlFor={neverId} className="flex items-center gap-1.5 text-xs text-[var(--ink-2,#3f3f46)]">
          <input
            id={neverId}
            type="checkbox"
            checked={value.never}
            disabled={disabled}
            onChange={(e) => onChange({ raw: value.raw, never: e.target.checked })}
          />
          Never expires
        </label>
      </div>

      {!parsed.ok && (
        <p id={errorId} role="alert" className="text-xs text-[var(--danger,#dc2626)]">
          {parsed.message}
        </p>
      )}
    </div>
  );
}
