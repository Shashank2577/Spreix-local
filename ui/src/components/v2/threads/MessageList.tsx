'use client';

import { useEffect, useRef } from 'react';
import { Skeleton } from '@/components/ui/v2/skeleton';
import type { GroundedCitation, ServedStatus } from '@/lib/grounding/types';
import { MessageBubble } from './MessageBubble';

export interface MessageAuthor {
  id: string;
  name: string;
  initials: string;
  color: string;
}

export interface Message {
  id: string;
  threadId: string;
  author: MessageAuthor;
  body: string;
  createdAt: string;
  relativeTime: string;
  /** Present on a verified answer ("Ask Spreix"); null/absent on a plain reply or an agent-run message. */
  groundingStatus?: ServedStatus | null;
  citations?: GroundedCitation[];
  coverage?: { complete: boolean; notes: string[] } | null;
}

interface MessageListProps {
  threadId: string;
  /** Messages fetched by the parent from GET /api/threads/[id]. */
  messages: Message[];
  isLoading: boolean;
}

export function MessageList({ threadId: _threadId, messages, isLoading }: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  // Scroll to bottom when messages load or new message arrives
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  if (isLoading) {
    return <MessageListSkeleton />;
  }

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center py-16 text-[13px] text-[var(--ink-3)]">
        No messages yet. Be the first to reply.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 py-4">
      {messages.map((msg, idx) => (
        <MessageBubble key={msg.id} message={msg} isFirst={idx === 0} />
      ))}
      <div ref={bottomRef} aria-hidden="true" />
    </div>
  );
}

function MessageListSkeleton() {
  return (
    <div className="flex flex-col gap-5 py-4" aria-busy="true" aria-label="Loading messages">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="flex items-start gap-3">
          <Skeleton className="h-8 w-8 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  );
}
