'use client';

/**
 * Project-scoped chat — "talk to this project."
 *
 * Posts to /api/projects/:id/chat. Server-side processChat() fans out to
 * pgvector (transcripts + docs), Onyx (when enabled), and Cognee (facts)
 * scoped to the project. Used by both V1 and V2 project detail pages.
 *
 * On mount the latest saved conversation is loaded, so earlier answers come
 * back with their sources and grounding status (spec 003, Story 6).
 */

import { useEffect, useRef, useState } from 'react';
import { Send, Loader2, Bot, User as UserIcon } from 'lucide-react';
import { apiGet } from '@/lib/api-client';
import { Button } from '@/components/ui/v2/button';
import { GroundedAnswer } from '@/components/grounding/GroundedAnswer';
import { StageList } from '@/components/grounding/StageList';
import { postChat, upsertStage, type StageEvent } from '@/lib/ui-streaming/sse-client';
import type { GroundedAnswer as GroundedAnswerData, GroundedCitation } from '@/lib/grounding/types';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  citations?: GroundedCitation[];
  groundingStatus?: GroundedAnswerData['groundingStatus'];
  coverage?: GroundedAnswerData['coverage'];
  /** What the evidence does not cover; older answers have none. */
  gaps?: string[];
  suggestedQuestions?: string[];
}

// The shape returned by POST /api/projects/:id/chat (a GroundedAnswer, see
// specs/003-grounded-citations/contracts/chat-routes.md).
interface ChatResponseShape {
  response: GroundedAnswerData;
  conversationId: string;
}

// A saved message as GET /api/projects/:id/chat?conversationId= returns it.
interface SavedMessage {
  role: string;
  content: string;
  groundingStatus: GroundedAnswerData['groundingStatus'] | null;
  citations: GroundedCitation[];
  grounding: { coverage?: GroundedAnswerData['coverage']; gaps?: string[] } | null;
}

const toTurn = (m: SavedMessage): ChatTurn =>
  m.role === 'assistant'
    ? {
        role: 'assistant',
        content: m.content,
        citations: m.citations,
        groundingStatus: m.groundingStatus ?? undefined,
        coverage: m.grounding?.coverage,
        gaps: m.grounding?.gaps ?? [],
      }
    : { role: 'user', content: m.content };

interface Props {
  projectId: string;
  className?: string;
}

export function ProjectChatPanel({ projectId, className }: Props) {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [stages, setStages] = useState<StageEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  // The question in flight: aborted when the panel unmounts or the project changes.
  const inFlightRef = useRef<AbortController | null>(null);

  useEffect(() => () => inFlightRef.current?.abort(), [projectId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, pending, stages]);

  // Reopen the most recent saved conversation. A question asked before it
  // finishes loading wins: the saved turns are only used while the panel is empty.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const list = await apiGet<{ data: { data: Array<{ id: string }> } }>(`/api/projects/${projectId}/chat`);
      const latest = list.data?.data?.[0];
      if (!latest) return;
      const saved = await apiGet<{ data: { id: string; messages: SavedMessage[] } }>(
        `/api/projects/${projectId}/chat?conversationId=${latest.id}`,
      );
      if (cancelled) return;
      setConversationId((current) => current ?? saved.data.id);
      setTurns((current) => (current.length === 0 ? saved.data.messages.map(toTurn) : current));
    })().catch((e) => {
      if (!cancelled) setError(e instanceof Error ? `Couldn't load the earlier conversation: ${e.message}` : "Couldn't load the earlier conversation");
    });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const send = async () => {
    const message = input.trim();
    if (!message || pending) return;
    setError(null);
    setStages([]);
    setPending(true);
    inFlightRef.current?.abort();
    const controller = new AbortController();
    inFlightRef.current = controller;
    setTurns((t) => [...t, { role: 'user', content: message }]);
    setInput('');
    try {
      // Stages stream in while the answer is built (spec 005, C4); a server that
      // does not stream answers plain JSON and postChat returns that body.
      const res = await postChat<ChatResponseShape>({
        url: `/api/projects/${projectId}/chat`,
        body: { message, conversationId },
        onStage: (stage) => setStages((prev) => upsertStage(prev, stage)),
        signal: controller.signal,
      });
      setConversationId(res.conversationId);
      setTurns((t) => [
        ...t,
        {
          role: 'assistant',
          content: res.response.content || '(no answer)',
          citations: res.response.citations,
          groundingStatus: res.response.groundingStatus,
          coverage: res.response.coverage,
          gaps: res.response.gaps ?? [],
          suggestedQuestions: res.response.suggestedQuestions,
        },
      ]);
    } catch (e) {
      if (controller.signal.aborted) return; // unmounted or moved to another project
      setError(e instanceof Error ? e.message : 'Chat failed');
    } finally {
      if (inFlightRef.current === controller) {
        setPending(false);
        setStages([]);
      }
    }
  };

  return (
    <div className={`flex flex-col rounded-lg border border-gray-200 bg-white ${className ?? ''}`}>
      {/* Without a className (V1) the thread keeps its fixed 320–480px box. When
          the caller sizes the panel (V2 Ask), the thread fills it and the
          composer stays pinned at the bottom, so there is one scroll region. */}
      <div
        className="min-h-0 flex-1 overflow-y-auto px-4 py-3"
        style={className ? undefined : { minHeight: 320, maxHeight: 480 }}
      >
        {turns.length === 0 ? (
          <div className="flex h-full items-center justify-center text-center">
            <div className="max-w-sm text-[13px] leading-[18px] text-gray-600">
              <Bot className="mx-auto mb-2 h-6 w-6 text-gray-400" />
              <p>Ask anything about this project — meetings, documents, decisions, action items.</p>
              <p className="mt-2 text-[12px] leading-[16px] text-gray-400">
                Try: <em>"What did we decide last sprint?"</em>
              </p>
            </div>
          </div>
        ) : (
          <ul className="space-y-3">
            {turns.map((t, i) => (
              <li key={i} className={`flex gap-2 ${t.role === 'user' ? 'flex-row-reverse' : ''}`}>
                <div className="mt-1 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-gray-100">
                  {t.role === 'user' ? (
                    <UserIcon className="h-4 w-4 text-gray-500" />
                  ) : (
                    <Bot className="h-4 w-4 text-gray-500" />
                  )}
                </div>
                <div className="max-w-[80%] space-y-2">
                  <div
                    className={`rounded-lg px-3 py-2 text-[15px] leading-[22px] ${
                      t.role === 'user' ? 'whitespace-pre-wrap bg-gray-900 text-white' : 'bg-gray-100 text-gray-900'
                    }`}
                  >
                    {t.role === 'assistant' ? (
                      <GroundedAnswer
                        answer={{ content: t.content, citations: t.citations ?? [], groundingStatus: t.groundingStatus, coverage: t.coverage, gaps: t.gaps }}
                      />
                    ) : (
                      t.content
                    )}
                  </div>

                  {t.role === 'assistant' && t.suggestedQuestions && t.suggestedQuestions.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {t.suggestedQuestions.map((q, qi) => (
                        <button
                          key={qi}
                          type="button"
                          onClick={() => {
                            setInput(q);
                          }}
                          className="rounded-full border border-gray-300 bg-white px-3 py-1 text-[12px] leading-[16px] text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-900"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            ))}
            {pending && (
              <li className="flex gap-2">
                <div className="mt-1 flex h-6 w-6 items-center justify-center rounded-full bg-gray-100">
                  <Bot className="h-4 w-4 text-gray-500" />
                </div>
                <div className="rounded-lg bg-gray-100 px-3 py-2">
                  <StageList stages={stages} />
                </div>
              </li>
            )}
            <div ref={bottomRef} />
          </ul>
        )}
      </div>

      {error && (
        <div className="border-t border-red-200 bg-red-50 px-3 py-2 text-[13px] leading-[18px] text-red-700">{error}</div>
      )}

      <div className="border-t border-gray-200 p-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          className="flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask this project…"
            disabled={pending}
            aria-label="Ask this project"
            className="min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-3 py-2 text-[15px] leading-[22px] focus-visible:border-gray-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-900"
          />
          <Button type="submit" disabled={pending || !input.trim()} className="gap-2">
            {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
            Send
          </Button>
        </form>
      </div>
    </div>
  );
}
