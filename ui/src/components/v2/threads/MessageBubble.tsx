'use client';

import { useState } from 'react';
import { Reply, SmilePlus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { GroundedAnswer } from '@/components/grounding/GroundedAnswer';
import type { Message } from './MessageList';

interface MessageBubbleProps {
  message: Message;
  isFirst?: boolean;
}

export function MessageBubble({ message, isFirst = false }: MessageBubbleProps) {
  const [hovered, setHovered] = useState(false);
  const { author, body, relativeTime } = message;

  return (
    <div
      className="group flex items-start gap-3"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Avatar */}
      <div
        style={{ backgroundColor: author.color }}
        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
        aria-hidden="true"
      >
        {author.initials.charAt(0)}
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1">
        {/* Author + time */}
        <div className="mb-1 flex items-baseline gap-2">
          <span className="text-sm font-semibold text-[var(--ink-1)]">{author.name}</span>
          <span className="text-[11px] text-[var(--ink-3)]">{relativeTime}</span>
        </div>

        {/* A verified answer shows its status and sources; anything else is plain text. */}
        {message.groundingStatus ? (
          <div className="text-[var(--ink-2)]">
            <GroundedAnswer
              answer={{
                content: body,
                citations: message.citations ?? [],
                groundingStatus: message.groundingStatus,
                coverage: message.coverage,
              }}
            />
          </div>
        ) : (
          <p
            className={cn(
              'text-[13px] leading-[1.6] text-[var(--ink-2)]',
              isFirst && 'text-[var(--ink-1)]',
            )}
          >
            {body}
          </p>
        )}

        {/* Action row (visible on hover) */}
        <div
          className={cn(
            'mt-1.5 flex items-center gap-1 transition-opacity',
            hovered ? 'opacity-100' : 'opacity-0',
          )}
          aria-hidden={!hovered}
        >
          {/* TODO: wire up reply/react to POST /api/threads/[id]/messages */}
          <button
            type="button"
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--ink-3)] hover:bg-[var(--surface-2)] hover:text-[var(--ink-1)]"
          >
            <Reply className="h-3 w-3" />
            Reply
          </button>
          <button
            type="button"
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--ink-3)] hover:bg-[var(--surface-2)] hover:text-[var(--ink-1)]"
          >
            <SmilePlus className="h-3 w-3" />
            React
          </button>
        </div>
      </div>
    </div>
  );
}
