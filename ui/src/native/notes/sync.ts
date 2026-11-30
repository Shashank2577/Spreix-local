/**
 * Offline-first notes sync (docs/handoff/backend/05-notes.md §5).
 *
 *  - The local copy is the source of truth while editing; every keystroke is persisted before anything else.
 *  - Writes carry the last server ETag (If-Match), or If-None-Match: * for a note the server does not have yet.
 *  - A 412 never loses data: both versions are kept and the person chooses. There is no last-write-wins.
 *  - "Not synced" is a visible state with the reason; unsent edits survive offline and an app kill.
 */
import type { KeyValueStore } from '@/native/kv';
import { ApiProblem } from '@/native/upload/api';
import { NotesConflict, type NotesApi, type ServerNote } from '@/native/notes/api';

export const MAX_NOTES_BYTES = 256 * 1024;
const KEY = (id: string) => `spreix.notes.${id}`;

export type NotesStatus = 'synced' | 'saving' | 'not_synced' | 'conflict' | 'error';

interface Persisted {
  markdown: string;
  /** Last server version this copy is based on. */
  base: ServerNote;
  dirty: boolean;
  conflict?: ServerNote;
}

export interface NotesSnapshot {
  recordingId: string;
  markdown: string;
  status: NotesStatus;
  /** Why the status is not "synced" (offline, server problem, too large, …). */
  detail?: string;
  /** Present when status is "conflict": the other version. */
  server?: ServerNote;
}

export interface NotesSyncOptions {
  debounceMs?: number;
  /** Retry delays after a retryable failure; the last repeats. */
  backoffMs?: number[];
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
}

interface Live { rec: Persisted; status: NotesStatus; detail?: string; timer?: unknown; flight?: Promise<void>; attempts: number; again?: boolean }

export type ConflictChoice = 'mine' | 'theirs' | { merged: string };

export class NotesSync {
  private live = new Map<string, Live>();
  private listeners = new Map<string, Set<() => void>>();
  private snapshots = new Map<string, NotesSnapshot>();
  private readonly debounceMs: number;
  private readonly backoff: number[];
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (t: unknown) => void;

  constructor(private readonly kv: KeyValueStore, private readonly api: NotesApi, opts: NotesSyncOptions = {}) {
    this.debounceMs = opts.debounceMs ?? 2000;
    this.backoff = opts.backoffMs ?? [5000, 15000, 60000];
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  }

  subscribe = (id: string, l: () => void): (() => void) => {
    const set = this.listeners.get(id) ?? new Set();
    set.add(l);
    this.listeners.set(id, set);
    return () => set.delete(l);
  };

  getSnapshot = (id: string): NotesSnapshot | null => this.snapshots.get(id) ?? null;

  /**
   * Loads the notes for a recording. First time ever needs the server (we need its ETag); after that it works offline.
   * Throws when there is no local copy and the server cannot be reached, because inventing an empty note could hide
   * the real one.
   */
  async open(id: string): Promise<NotesSnapshot> {
    let live = this.live.get(id);
    if (!live) {
      const stored = await this.readStored(id);
      if (stored) live = { rec: stored, status: 'synced', attempts: 0 };
      else {
        const server = await this.api.get(id); // may throw: the caller shows it
        live = { rec: { markdown: server.markdown, base: server, dirty: false }, status: 'synced', attempts: 0 };
        await this.persist(id, live.rec);
      }
      this.live.set(id, live);
    }
    if (live.rec.conflict) this.setStatus(id, live, 'conflict');
    else if (live.rec.dirty) { this.setStatus(id, live, 'not_synced', 'Not saved to the server yet'); void this.push(id); }
    else { this.publish(id, live); void this.refresh(id); }
    return this.getSnapshot(id)!;
  }

  /** Pulls the server version when there is nothing unsent. Failure leaves the local copy and says "not synced". */
  private async refresh(id: string): Promise<void> {
    const live = this.live.get(id);
    if (!live || live.rec.dirty || live.rec.conflict || live.flight) return;
    try {
      const server = await this.api.get(id);
      if (live.rec.dirty || live.rec.conflict) return; // edited while we were fetching
      if (server.etag !== live.rec.base.etag) {
        live.rec = { markdown: server.markdown, base: server, dirty: false };
        await this.persist(id, live.rec);
      }
      this.setStatus(id, live, 'synced');
    } catch (e) {
      this.setStatus(id, live, 'not_synced', `Could not check for newer notes (${messageOf(e)})`);
    }
  }

  /** Records an edit. The text is persisted first; the upload follows after a quiet period. */
  async edit(id: string, markdown: string): Promise<void> {
    const live = this.live.get(id);
    if (!live) throw new Error('Notes were not opened');
    if (live.rec.conflict) throw new Error('Resolve the conflict before editing');
    live.rec = { ...live.rec, markdown, dirty: markdown !== live.rec.base.markdown };
    if (live.timer) this.clearTimer(live.timer);
    live.timer = undefined;
    // Publish before the (async) write so a controlled text field always reads back exactly what was typed.
    const problem = live.rec.dirty ? validate(markdown) : null;
    if (!live.rec.dirty) this.setStatus(id, live, 'synced');
    else if (problem) this.setStatus(id, live, 'error', problem);
    else this.setStatus(id, live, 'not_synced', 'Saving…');
    await this.persist(id, live.rec);
    if (live.rec.dirty && !problem && live.rec.markdown === markdown) {
      live.timer = this.setTimer(() => { live.timer = undefined; void this.push(id); }, this.debounceMs);
    }
  }

  /** Sends unsent edits now (also the "Retry" button, and what runs when the network or the app comes back). */
  async push(id: string): Promise<void> {
    const live = this.live.get(id);
    if (!live || !live.rec.dirty || live.rec.conflict) return;
    if (live.timer) { this.clearTimer(live.timer); live.timer = undefined; }
    if (live.flight) { live.again = true; return live.flight; }
    live.flight = this.doPush(id, live).finally(() => {
      live.flight = undefined;
      if (live.again) { live.again = false; void this.push(id); }
    });
    return live.flight;
  }

  async pushAll(): Promise<void> {
    await Promise.all([...this.live.keys()].map((id) => this.push(id)));
  }

  private async doPush(id: string, live: Live): Promise<void> {
    const sending = live.rec.markdown;
    const problem = validate(sending);
    if (problem) { this.setStatus(id, live, 'error', problem); return; }
    this.setStatus(id, live, 'saving');
    try {
      const etag = live.rec.base.etag;
      const saved = await this.api.put(id, sending, etag ? { ifMatch: etag } : { ifNoneMatch: true });
      live.attempts = 0;
      const unchanged = live.rec.markdown === sending;
      live.rec = { markdown: live.rec.markdown, base: saved, dirty: !unchanged };
      await this.persist(id, live.rec);
      if (unchanged) this.setStatus(id, live, 'synced');
      else { this.setStatus(id, live, 'not_synced', 'Saving…'); live.again = true; }
    } catch (e) {
      if (e instanceof NotesConflict) return this.onConflict(id, live, e.current);
      const retryable = !(e instanceof ApiProblem) || e.retryable || e.status === 401;
      const detail = e instanceof ApiProblem && e.status === 401 ? 'Sign in again to sync your notes' : messageOf(e);
      if (!retryable) { this.setStatus(id, live, 'error', detail); return; }
      this.setStatus(id, live, 'not_synced', detail);
      const delay = this.backoff[Math.min(live.attempts, this.backoff.length - 1)];
      live.attempts += 1;
      live.timer = this.setTimer(() => { live.timer = undefined; void this.push(id); }, delay);
    }
  }

  private async onConflict(id: string, live: Live, current: ServerNote): Promise<void> {
    if (current.markdown === live.rec.markdown) {
      // Both sides ended up with the same text: nothing to decide.
      live.rec = { markdown: current.markdown, base: current, dirty: false };
      await this.persist(id, live.rec);
      this.setStatus(id, live, 'synced');
      return;
    }
    live.rec = { ...live.rec, conflict: current };
    await this.persist(id, live.rec);
    this.setStatus(id, live, 'conflict');
  }

  /** The person chose. "mine" overwrites the server copy on purpose; "theirs" drops local edits on purpose. */
  async resolve(id: string, choice: ConflictChoice): Promise<void> {
    const live = this.live.get(id);
    if (!live?.rec.conflict) throw new Error('There is no conflict to resolve');
    const server = live.rec.conflict;
    const markdown = choice === 'mine' ? live.rec.markdown : choice === 'theirs' ? server.markdown : choice.merged;
    live.rec = { markdown, base: server, dirty: markdown !== server.markdown };
    await this.persist(id, live.rec);
    if (!live.rec.dirty) { this.setStatus(id, live, 'synced'); return; }
    this.setStatus(id, live, 'not_synced', 'Saving…');
    await this.push(id);
  }

  private setStatus(id: string, live: Live, status: NotesStatus, detail?: string): void {
    live.status = status;
    live.detail = detail;
    this.publish(id, live);
  }

  private publish(id: string, live: Live): void {
    this.snapshots.set(id, { recordingId: id, markdown: live.rec.markdown, status: live.status, detail: live.detail, server: live.rec.conflict });
    this.listeners.get(id)?.forEach((l) => l());
  }

  private async persist(id: string, rec: Persisted): Promise<void> {
    await this.kv.set(KEY(id), JSON.stringify(rec));
  }

  private async readStored(id: string): Promise<Persisted | null> {
    const raw = await this.kv.get(KEY(id));
    if (raw === null) return null;
    try {
      const p = JSON.parse(raw) as Persisted;
      if (typeof p.markdown !== 'string' || typeof p.dirty !== 'boolean' || typeof p.base?.markdown !== 'string') throw new Error('shape');
      return p;
    } catch {
      // Never overwrite something we cannot read: the unsent text may still be recoverable by support.
      throw new Error('Saved notes on this device could not be read. They were left untouched; contact support.');
    }
  }
}

function validate(markdown: string): string | null {
  if (markdown.includes('\u0000')) return 'Notes cannot contain null characters.';
  const bytes = new TextEncoder().encode(markdown).length;
  if (bytes > MAX_NOTES_BYTES) return `These notes are too large to sync (${Math.ceil(bytes / 1024)} KB; the limit is ${MAX_NOTES_BYTES / 1024} KB). Shorten them to sync.`;
  return null;
}

function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
