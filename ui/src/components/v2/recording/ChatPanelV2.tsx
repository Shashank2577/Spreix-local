'use client';

/**
 * ChatPanelV2 — the v2 Ask-AI chat with persistent history.
 *
 * Replaces the old thin wrapper that auto-submitted `initialMessage` by
 * dispatching synthetic DOM events into the v1 ChatPanel. That hack raced the
 * async history load: the question fired with conversationId=null before the
 * previous conversation resolved, so EVERY drawer-open minted a brand-new
 * conversation and the panel never showed what was asked before (live
 * complaint 2026-09-07).
 *
 * Order of operations here is the whole fix:
 *   1. Load the most recent conversation for (recording, user) and render it.
 *   2. Only after history has resolved, auto-send `initialMessage` — with the
 *      loaded conversationId, so one recording keeps ONE running thread.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState, useRef, useEffect, useCallback, useEffectEvent } from 'react';
import { Send, Loader2, Sparkles, User, Bot } from 'lucide-react';
import { GroundedAnswer } from '@/components/grounding/GroundedAnswer';
import { StageList } from '@/components/grounding/StageList';
import { ChatStreamError, postChat, upsertStage, type StageEvent } from '@/lib/ui-streaming/sse-client';
import type { GroundedCitation, ServedStatus } from '@/lib/grounding/types';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: GroundedCitation[];
  groundingStatus?: ServedStatus | null;
  coverage?: { complete: boolean; notes: string[] } | null;
  /** What the evidence does not cover; older answers have none. */
  gaps?: string[];
  createdAt: string;
}

interface ChatPanelV2Props {
  recordingId: string;
  userId: string;
  initialMessage?: string;
  /** A source was clicked: seek the player and mark the cited line. */
  onCitationClick?: (citation: GroundedCitation) => void;
}

export function ChatPanelV2({
  recordingId,
  userId,
  initialMessage,
  onCitationClick,
}: ChatPanelV2Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [stages, setStages] = useState<StageEvent[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [suggestedQuestions, setSuggestedQuestions] = useState<string[]>([]);
  const conversationIdRef = useRef<string | null>(null);
  const didAutoSend = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  // The question in flight: aborted when the panel unmounts or moves to another recording.
  const inFlightRef = useRef<AbortController | null>(null);

  useEffect(() => () => inFlightRef.current?.abort(), [recordingId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading, stages]);

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      setMessages((prev) => [
        ...prev,
        {
          id: `user-${Date.now()}`,
          role: 'user',
          content: trimmed,
          createdAt: new Date().toISOString(),
        },
      ]);
      setInput('');
      setStages([]);
      setIsLoading(true);
      inFlightRef.current?.abort();
      const controller = new AbortController();
      inFlightRef.current = controller;

      try {
        // Streams the pipeline's stages while it works; a server that does not
        // stream answers plain JSON and postChat returns that body just the same.
        const data = await postChat<{
          response?: { content?: string; citations?: GroundedCitation[]; groundingStatus?: ServedStatus | null; coverage?: Message['coverage']; gaps?: string[]; suggestedQuestions?: string[] };
          conversationId?: string | null;
          error?: { message?: string };
        }>({
          url: `/api/recordings/${recordingId}/chat`,
          body: { message: trimmed, userId, conversationId: conversationIdRef.current },
          onStage: (stage) => setStages((prev) => upsertStage(prev, stage)),
          signal: controller.signal,
        });
        const answer = data.response;
        const answerText = answer?.content;
        if (!answer || !answerText) {
          throw new Error(data.error?.message || 'Invalid response from chat service');
        }
        conversationIdRef.current = data.conversationId ?? conversationIdRef.current;

        setMessages((prev) => [
          ...prev,
          {
            id: `assistant-${Date.now()}`,
            role: 'assistant',
            content: answerText,
            citations: answer.citations,
            groundingStatus: answer.groundingStatus,
            coverage: answer.coverage,
            gaps: answer.gaps ?? [],
            createdAt: new Date().toISOString(),
          },
        ]);
        setSuggestedQuestions(answer.suggestedQuestions || []);
      } catch (error) {
        // The panel went away or moved on: nothing to show.
        if (controller.signal.aborted) return;
        // Not having a transcript yet is no longer an error: the server answers
        // that case with a plain "not found" answer and a coverage note.
        // A streamed `error` event, a 402 quota stop or a stalled stream say why.
        const content =
          error instanceof ChatStreamError && error.message
            ? error.message
            : 'Sorry, I ran into an error answering that. Please try again.';
        setMessages((prev) => [
          ...prev,
          { id: `error-${Date.now()}`, role: 'assistant', content, createdAt: new Date().toISOString() },
        ]);
      } finally {
        if (inFlightRef.current === controller) {
          setIsLoading(false);
          setStages([]);
        }
      }
    },
    [recordingId, userId]
  );

  // The pre-filled question goes out once, after history: an Effect Event so
  // it reads the current initialMessage/sendMessage without re-running the
  // history load when they change.
  const sendInitialMessageOnce = useEffectEvent(() => {
    if (initialMessage && !didAutoSend.current) {
      didAutoSend.current = true;
      void sendMessage(initialMessage);
    }
  });

  // History first, then the pre-filled question — strictly in that order.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await spreixFetch(`/api/recordings/${recordingId}/chat?userId=${userId}`);
        if (res.ok) {
          const data = await res.json();
          const latest = (data.data?.data || data.data || [])[0];
          if (latest && !cancelled) {
            const convRes = await spreixFetch(
              `/api/recordings/${recordingId}/chat?conversationId=${latest.id}`
            );
            if (convRes.ok) {
              const convData = await convRes.json();
              const conversation = convData.data;
              if (conversation?.messages?.length && !cancelled) {
                conversationIdRef.current = conversation.id;
                setMessages(
                  conversation.messages.map((m: Message & { grounding?: { coverage?: Message['coverage']; gaps?: string[] } | null }) => ({
                    id: m.id,
                    role: m.role,
                    content: m.content,
                    citations: m.citations,
                    groundingStatus: m.groundingStatus,
                    coverage: m.grounding?.coverage,
                    gaps: m.grounding?.gaps ?? [],
                    createdAt: m.createdAt,
                  }))
                );
              }
            }
          }
        }
      } catch {
        // History is best-effort; an empty panel is still usable.
      } finally {
        if (!cancelled) {
          setIsLoadingHistory(false);
          sendInitialMessageOnce();
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [recordingId, userId]);

  const empty = !isLoadingHistory && messages.length === 0 && !isLoading;

  return (
    <div
      className="flex h-full flex-col"
      style={{ fontFamily: 'var(--font-v2-sans)', background: 'var(--surface-0)' }}
    >
      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {isLoadingHistory ? (
          <div className="flex flex-col items-center justify-center h-full py-8">
            <Loader2 className="h-6 w-6 animate-spin" style={{ color: 'var(--accent)' }} />
            <p className="text-[13px] leading-[18px] mt-3" style={{ color: 'var(--ink-3)' }}>
              Loading conversation…
            </p>
          </div>
        ) : empty ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-8">
            <Sparkles className="h-8 w-8 mb-3" style={{ color: 'var(--accent)' }} />
            <h3 className="font-v2-serif text-[18px] leading-[24px] font-medium" style={{ color: 'var(--ink-1)' }}>
              Ask anything about this meeting
            </h3>
            <p className="text-[13px] leading-[18px] mt-1 max-w-[260px]" style={{ color: 'var(--ink-3)' }}>
              Your questions and answers are saved here, so you can pick the
              conversation back up any time.
            </p>
          </div>
        ) : (
          <>
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex gap-3 ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {message.role === 'assistant' && (
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                    style={{ background: 'var(--accent-soft)' }}
                  >
                    <Bot className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                  </div>
                )}
                <div
                  className="max-w-[82%] rounded-[var(--r-md)] px-3 py-2"
                  style={
                    message.role === 'user'
                      ? { background: 'var(--accent)', color: 'var(--surface-0)' }
                      : {
                          background: 'var(--surface-1)',
                          border: '1px solid var(--line)',
                          color: 'var(--ink-1)',
                        }
                  }
                >
                  {message.role === 'assistant' ? (
                    <GroundedAnswer
                      answer={{ content: message.content, citations: message.citations ?? [], groundingStatus: message.groundingStatus, coverage: message.coverage, gaps: message.gaps }}
                      onCitationClick={onCitationClick}
                    />
                  ) : (
                    <p className="text-[15px] leading-[22px] whitespace-pre-wrap">{message.content}</p>
                  )}
                </div>
                {message.role === 'user' && (
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                    style={{ background: 'var(--surface-2)' }}
                  >
                    <User className="h-4 w-4" style={{ color: 'var(--ink-3)' }} />
                  </div>
                )}
              </div>
            ))}

            {suggestedQuestions.length > 0 && !isLoading && (
              <div className="pt-1">
                <p className="text-[12px] leading-[16px] mb-2" style={{ color: 'var(--ink-3)' }}>
                  You might also ask:
                </p>
                <div className="flex flex-wrap gap-2">
                  {suggestedQuestions.map((q, idx) => (
                    <button
                      key={idx}
                      onClick={() => sendMessage(q)}
                      className="text-[12px] leading-[16px] px-3 py-1 rounded-full transition-opacity hover:opacity-75 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                      style={{
                        background: 'var(--surface-1)',
                        border: '1px solid var(--line)',
                        color: 'var(--ink-2)',
                      }}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isLoading && (
              <div className="flex gap-3">
                <div
                  className="flex h-8 w-8 items-center justify-center rounded-full"
                  style={{ background: 'var(--accent-soft)' }}
                >
                  <Bot className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                </div>
                <div
                  className="rounded-[var(--r-md)] px-3 py-2"
                  style={{ background: 'var(--surface-1)', border: '1px solid var(--line)' }}
                >
                  <StageList stages={stages} />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* Input */}
      <div className="p-3" style={{ borderTop: '1px solid var(--line)' }}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!isLoading) sendMessage(input);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about the meeting…"
            disabled={isLoading}
            aria-label="Ask about the meeting"
            className="min-h-[44px] min-w-0 flex-1 rounded-[var(--r-md)] px-3 py-2 text-[15px] leading-[22px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50"
            style={{
              background: 'var(--surface-1)',
              border: '1px solid var(--line)',
              color: 'var(--ink-1)',
            }}
          />
          <button
            type="submit"
            disabled={!input.trim() || isLoading}
            className="flex items-center justify-center gap-2 rounded-[var(--r-md)] min-h-[44px] px-4 text-[15px] leading-[22px] font-medium md:min-h-[40px] disabled:opacity-40 transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{ background: 'var(--accent)', color: 'var(--surface-0)', outlineColor: 'var(--accent)' }}
          >
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
