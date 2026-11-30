'use client';

import { useState, useRef } from 'react';
import { SendHorizonal, AtSign, Paperclip, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { Textarea } from '@/components/ui/v2/textarea';
import { cn } from '@/lib/utils';

interface ComposeBarProps {
  threadId: string;
  disabled?: boolean;
  /** Called with the message text when the user submits */
  onSend?: (text: string) => void;
  /**
   * Called with the question when the user picks "Ask Spreix". Omit it for a
   * thread that is not linked to a meeting or project (there is nothing to ask).
   */
  onAsk?: (text: string) => void;
}

export function ComposeBar({ threadId: _threadId, disabled = false, onSend, onAsk }: ComposeBarProps) {
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Send on Cmd/Ctrl + Enter; ask Spreix on Cmd/Ctrl + Shift + Enter
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) handleAsk();
      else handleSend();
    }
  }

  function handleAsk() {
    const trimmed = value.trim();
    if (!trimmed || disabled || !onAsk) return;
    onAsk(trimmed);
    setValue('');
    textareaRef.current?.focus();
  }

  function handleSend() {
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    // TODO: POST /api/threads/[threadId]/messages with { content: trimmed }
    onSend?.(trimmed);
    setValue('');
    textareaRef.current?.focus();
  }

  const canSend = value.trim().length > 0 && !disabled;

  return (
    <div
      className={cn(
        'rounded-[var(--r-md)] border bg-[var(--surface-1)] transition-colors',
        focused ? 'border-[var(--ink-3)]' : 'border-[var(--line)]',
      )}
    >
      {/* Textarea */}
      <Textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder="Reply to this thread… (⌘↵ to send)"
        disabled={disabled}
        rows={3}
        className="resize-none border-0 bg-transparent px-3 py-3 text-[13px] leading-[1.6] shadow-none focus-visible:ring-0"
        aria-label="Compose reply"
      />

      {/* Toolbar */}
      <div className="flex items-center justify-between border-t border-[var(--line)] px-3 py-2">
        {/* Left: formatting actions (placeholder) */}
        <div className="flex items-center gap-1">
          {/* TODO: @mention picker — needs user list from GET /api/users */}
          <button
            type="button"
            title="Mention someone"
            disabled={disabled}
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--ink-3)] hover:bg-[var(--surface-2)] hover:text-[var(--ink-2)] disabled:pointer-events-none disabled:opacity-40"
          >
            <AtSign className="h-3.5 w-3.5" />
          </button>

          {/* TODO: attachment support — needs file upload endpoint */}
          <button
            type="button"
            title="Attach file"
            disabled={disabled}
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--ink-3)] hover:bg-[var(--surface-2)] hover:text-[var(--ink-2)] disabled:pointer-events-none disabled:opacity-40"
          >
            <Paperclip className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Right: Ask Spreix (a grounded answer with sources) and Send (a plain reply) */}
        <div className="flex items-center gap-2">
          {onAsk && (
            <Button
              variant="secondary"
              size="sm"
              disabled={!canSend}
              onClick={handleAsk}
              aria-label="Ask Spreix"
              title="Ask Spreix about this meeting or project (⌘⇧↵)"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Ask Spreix
            </Button>
          )}
          <Button
            variant="accent"
            size="sm"
            disabled={!canSend}
            onClick={handleSend}
            aria-label="Send reply"
          >
            <SendHorizonal className="h-3.5 w-3.5" />
            Send
          </Button>
        </div>
      </div>
    </div>
  );
}
