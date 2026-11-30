/**
 * Browser side of the chat stream (spec 005, contract C4).
 *
 * The chat routes answer a POST, so `EventSource` (GET only) is out: this reads
 * the response body with fetch + ReadableStream and parses the frames
 * `lib/grounding/sse.ts` writes:
 *
 *   event: stage    {"id","label","detail"?}
 *   event: answer   <the JSON body the route returns without a stream>
 *   event: error    {"message"}
 *
 * A response that is not `text/event-stream` (an older server, or a plain HTTP
 * error) is read as JSON, so callers get one code path either way.
 */

import { apiFetch } from '@/lib/http';
export interface StageEvent {
  id: string;
  label: string;
  detail?: string;
}

export interface SseFrame {
  event: string;
  data: string;
}

/**
 * Incremental SSE parser. Feed it decoded text in any chunking; it returns the
 * frames completed so far and keeps the unfinished tail for the next call.
 */
export class SseParser {
  private buffer = '';

  push(text: string): SseFrame[] {
    // A "\r\n" may be cut between two chunks: hold a trailing "\r" until the next one.
    const joined = this.buffer + text;
    const hold = joined.endsWith('\r');
    this.buffer = (hold ? joined.slice(0, -1) : joined).replace(/\r\n/g, '\n') + (hold ? '\r' : '');
    const frames: SseFrame[] = [];
    let end: number;
    while ((end = this.buffer.indexOf('\n\n')) !== -1) {
      const raw = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 2);
      const frame = parseFrame(raw);
      if (frame) frames.push(frame);
    }
    return frames;
  }

  /** The stream ended: a last frame without its closing blank line still counts. */
  flush(): SseFrame[] {
    const raw = this.buffer.replace(/\r/g, '').trim();
    this.buffer = '';
    const frame = raw ? parseFrame(raw) : null;
    return frame ? [frame] : [];
  }
}

function parseFrame(raw: string): SseFrame | null {
  let event = 'message';
  const data: string[] = [];
  for (const line of raw.split('\n')) {
    if (line === '' || line.startsWith(':')) continue; // blank or comment (keep-alive)
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
  }
  return data.length === 0 ? null : { event, data: data.join('\n') };
}

/** Thrown for an `error` event or a failed request; the message is safe to show. */
export class ChatStreamError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ChatStreamError';
  }
}

export interface PostChatOptions {
  url: string;
  body: unknown;
  onStage?: (stage: StageEvent) => void;
  /** Abort the request (the panel unmounted or moved to another recording or project). Rejects with the signal's AbortError. */
  signal?: AbortSignal;
  /** No byte (a `: ping` comment counts) for this long fails the request. Default 90 s. */
  idleTimeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export const DEFAULT_IDLE_TIMEOUT_MS = 90_000;
const TIMEOUT_MESSAGE = 'The answer is taking too long. Please try again.';
const UNEXPECTED_MESSAGE = 'The server sent an unexpected reply. Please try again.';

/** A chat body always carries `response`; anything else is not an answer. */
function ensureAnswer<T>(body: unknown): T {
  if (!body || typeof body !== 'object' || !('response' in body) || !(body as { response: unknown }).response) {
    const message = (body as { error?: { message?: unknown } | string } | null)?.error;
    const text = typeof message === 'string' ? message : typeof message?.message === 'string' ? message.message : null;
    throw new ChatStreamError(text || UNEXPECTED_MESSAGE);
  }
  return body as T;
}

const asStage = (value: unknown): StageEvent | null => {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== 'string' || typeof v.label !== 'string') return null;
  return { id: v.id, label: v.label, ...(typeof v.detail === 'string' ? { detail: v.detail } : {}) };
};

async function failure(res: Response): Promise<ChatStreamError> {
  let message = `Chat request failed (${res.status})`;
  try {
    const body = (await res.json()) as { error?: { message?: string } | string; message?: string };
    const found = typeof body.error === 'string' ? body.error : (body.error?.message ?? body.message);
    if (found) message = found;
  } catch {
    // keep the generic message
  }
  return new ChatStreamError(message, res.status);
}

/**
 * POST a chat message and resolve with the route's JSON body (the `answer`
 * event's data when streamed). `onStage` fires for each stage as it arrives.
 */
export async function postChat<T = unknown>({ url, body, onStage, signal, idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS, fetchImpl }: PostChatOptions): Promise<T> {
  // apiFetch, not fetch: a relative /api path has no server under file://, capacitor:// or Spreix Local
  const doFetch = fetchImpl ?? apiFetch;
  const ctrl = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = () => {
    clearTimeout(timer);
    if (idleTimeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        ctrl.abort();
      }, idleTimeoutMs);
    }
  };
  const onOuterAbort = () => ctrl.abort(signal?.reason);
  if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  signal?.addEventListener('abort', onOuterAbort, { once: true });

  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    arm();
    const res = await doFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    arm();
    if (!res.ok) throw await failure(res);

    const type = res.headers.get('content-type') ?? '';
    if (!type.includes('text/event-stream') || !res.body) {
      return ensureAnswer<T>(await res.json());
    }

    reader = res.body.getReader();
    const decoder = new TextDecoder();
    const parser = new SseParser();
    let answer: { value: T } | null = null;

    const handle = (frame: SseFrame) => {
      let payload: unknown;
      try {
        payload = JSON.parse(frame.data);
      } catch {
        return; // a malformed frame is skipped, not fatal
      }
      if (frame.event === 'stage') {
        const stage = asStage(payload);
        if (stage) onStage?.(stage);
      } else if (frame.event === 'answer') {
        answer = { value: ensureAnswer<T>(payload) };
      } else if (frame.event === 'error') {
        const message = (payload as { message?: unknown } | null)?.message;
        throw new ChatStreamError(typeof message === 'string' && message ? message : 'Something went wrong while answering. Please try again.');
      }
    };

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      arm(); // any bytes, a `: ping` comment included, prove the server is alive
      for (const frame of parser.push(decoder.decode(value, { stream: true }))) handle(frame);
    }
    for (const frame of parser.push(decoder.decode())) handle(frame);
    for (const frame of parser.flush()) handle(frame);

    if (!answer) throw new ChatStreamError('The answer did not arrive. Please try again.');
    return (answer as { value: T }).value;
  } catch (error) {
    if (timedOut) throw new ChatStreamError(TIMEOUT_MESSAGE);
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onOuterAbort);
    // Stop reading: after an `error` frame, a timeout or an abort the body is not needed.
    reader?.cancel().catch(() => undefined);
  }
}

/** Add or replace a stage by id, keeping arrival order (a repeated id updates in place). */
export function upsertStage(stages: StageEvent[], next: StageEvent): StageEvent[] {
  const i = stages.findIndex((s) => s.id === next.id);
  if (i === -1) return [...stages, next];
  const copy = stages.slice();
  copy[i] = next;
  return copy;
}
