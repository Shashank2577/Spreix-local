'use client';

import { useState, useRef } from 'react';
import { Search, CornerDownLeft } from 'lucide-react';

// ── types ────────────────────────────────────────────────────────────────────

interface AskCardProps {
  onAsk: (question: string) => void;
  /** Opens the chat drawer showing the saved conversation, no new question. */
  onOpenHistory?: () => void;
  /** Canned questions rendered as clickable suggestions */
  suggestions?: string[];
  isLoading?: boolean;
}

const DEFAULT_SUGGESTIONS = [
  'Summarise the key decisions',
  'What are the main risks from this meeting?',
  'Who owns the most action items?',
];

// ── component ────────────────────────────────────────────────────────────────

/**
 * AskCard — the "Ask anything" chat input that drives the ChatPanel.
 *
 * Submitting the form calls onAsk which opens the chat slide-over (existing v4
 * ChatPanel is wired up in the page) with the pre-filled question.
 */
export function AskCard({
  onAsk,
  onOpenHistory,
  suggestions = DEFAULT_SUGGESTIONS,
  isLoading = false,
}: AskCardProps) {
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  function submit(q: string) {
    const q2 = q.trim();
    if (!q2) return;
    onAsk(q2);
    setValue('');
  }

  return (
    <div
      className="rounded-[var(--r-lg)] p-4"
      style={{
        background: 'linear-gradient(160deg, var(--accent-soft), var(--surface-1))',
        border: '1px solid var(--line)',
        fontFamily: 'var(--font-v2-sans)',
      }}
    >
      <p className="text-[11px] font-medium uppercase tracking-wide mb-2.5" style={{ color: 'var(--ink-3)' }}>
        Ask anything about this meeting
      </p>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(value);
        }}
        className="flex items-center gap-2 rounded-[var(--r-md)] px-3 py-2.5 transition-colors"
        style={{
          background: 'var(--surface-1)',
          border: '1px solid var(--line)',
        }}
        onClick={() => inputRef.current?.focus()}
      >
        <Search size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="What did they decide about the launch?"
          disabled={isLoading}
          className="flex-1 bg-transparent outline-none text-[13px]"
          style={{
            color: 'var(--ink-1)',
            fontFamily: 'var(--font-v2-sans)',
          }}
        />
        <kbd
          className="hidden sm:inline-flex items-center gap-0.5 rounded text-[10px] px-1 py-0.5 shrink-0"
          style={{
            border: '1px solid var(--line)',
            color: 'var(--ink-3)',
            background: 'var(--surface-2)',
            fontFamily: 'var(--font-v2-mono)',
          }}
        >
          <CornerDownLeft size={9} />
        </kbd>
      </form>

      {/* Suggestions */}
      <div className="flex flex-col gap-0.5 mt-2">
        {suggestions.map((s, i) => (
          <button
            key={i}
            onClick={() => submit(s)}
            className="text-left text-[12px] px-1.5 py-1.5 rounded transition-colors hover:bg-[var(--surface-1)]"
            style={{ color: 'var(--ink-2)' }}
          >
            → {s}
          </button>
        ))}
        {onOpenHistory && (
          <button
            onClick={onOpenHistory}
            className="text-left text-[12px] px-1.5 py-1.5 rounded transition-colors hover:bg-[var(--surface-1)]"
            style={{ color: 'var(--ink-3)' }}
          >
            ↺ View past questions & answers
          </button>
        )}
      </div>
    </div>
  );
}
