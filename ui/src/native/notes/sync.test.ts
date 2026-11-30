import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryKv, type KeyValueStore } from '@/native/kv';
import { ApiProblem } from '@/native/upload/api';
import { NotesConflict, type NotesApi, type Precondition, type ServerNote } from '@/native/notes/api';
import { MAX_NOTES_BYTES, NotesSync } from '@/native/notes/sync';

/** An in-memory server with real ETag/precondition semantics, and switchable failures. */
class FakeServer implements NotesApi {
  note: ServerNote = { markdown: '', etag: null, updatedAt: null };
  n = 0;
  offline = false;
  failWith: ApiProblem | null = null;
  puts: Array<{ markdown: string; pre: Precondition }> = [];
  gets = 0;
  async get(): Promise<ServerNote> {
    this.gets++;
    if (this.offline) throw new ApiProblem('Could not reach the server (offline)', 0, null);
    return { ...this.note };
  }
  async put(_id: string, markdown: string, pre: Precondition): Promise<ServerNote> {
    if (this.offline) throw new ApiProblem('Could not reach the server (offline)', 0, null);
    if (this.failWith) throw this.failWith;
    this.puts.push({ markdown, pre });
    const stale = 'ifMatch' in pre ? pre.ifMatch !== this.note.etag : this.note.etag !== null;
    if (stale) throw new NotesConflict({ ...this.note });
    this.note = { markdown, etag: `"e${++this.n}"`, updatedAt: '2026-10-20T10:00:00Z' };
    return { ...this.note };
  }
}

let kv: KeyValueStore;
let server: FakeServer;
const make = () => new NotesSync(kv, server, { debounceMs: 2000, backoffMs: [5000, 15000] });
const flush = async () => { await vi.advanceTimersByTimeAsync(0); };
const ID = 'rec-1';

beforeEach(() => { vi.useFakeTimers(); kv = createMemoryKv(); server = new FakeServer(); });
afterEach(() => vi.useRealTimers());

describe('open', () => {
  it('loads an explicit empty note for a recording with none', async () => {
    const s = await make().open(ID);
    expect(s).toMatchObject({ markdown: '', status: 'synced' });
  });
  it('loads the server note and keeps it for offline use', async () => {
    server.note = { markdown: 'hello', etag: '"a"', updatedAt: null };
    const sync = make();
    await sync.open(ID);
    server.offline = true;
    const again = await make().open(ID); // a fresh instance = app restarted, offline
    expect(again.markdown).toBe('hello');
  });
  it('throws (does not invent an empty note) when there is no local copy and no server', async () => {
    server.offline = true;
    await expect(make().open(ID)).rejects.toThrow(/offline/);
    expect(await kv.get('spreix.notes.rec-1')).toBeNull();
  });
  it('picks up a newer server version when there is nothing unsent', async () => {
    server.note = { markdown: 'v1', etag: '"a"', updatedAt: null };
    const sync = make();
    await sync.open(ID);
    server.note = { markdown: 'v2', etag: '"b"', updatedAt: null };
    await sync.open(ID);
    await flush();
    expect(sync.getSnapshot(ID)).toMatchObject({ markdown: 'v2', status: 'synced' });
  });
  it('says "not synced" with the reason when the refresh fails, and keeps the local text', async () => {
    server.note = { markdown: 'v1', etag: '"a"', updatedAt: null };
    const sync = make();
    await sync.open(ID);
    server.offline = true;
    await sync.open(ID);
    await flush();
    expect(sync.getSnapshot(ID)).toMatchObject({ markdown: 'v1', status: 'not_synced' });
    expect(sync.getSnapshot(ID)!.detail).toMatch(/newer notes/);
  });
  it('refuses to overwrite unreadable saved notes', async () => {
    await kv.set('spreix.notes.rec-1', '{broken');
    await expect(make().open(ID)).rejects.toThrow(/could not be read/);
    expect(await kv.get('spreix.notes.rec-1')).toBe('{broken');
  });
});

describe('autosave', () => {
  it('first write of a note uses If-None-Match, later writes use the last ETag', async () => {
    const sync = make();
    await sync.open(ID);
    await sync.edit(ID, 'one');
    await vi.advanceTimersByTimeAsync(2000);
    await sync.edit(ID, 'two');
    await vi.advanceTimersByTimeAsync(2000);
    expect(server.puts.map((p) => p.pre)).toEqual([{ ifNoneMatch: true }, { ifMatch: '"e1"' }]);
    expect(sync.getSnapshot(ID)).toMatchObject({ markdown: 'two', status: 'synced' });
  });
  it('debounces: many keystrokes within the quiet period make one request', async () => {
    const sync = make();
    await sync.open(ID);
    for (const t of ['a', 'ab', 'abc']) { await sync.edit(ID, t); await vi.advanceTimersByTimeAsync(500); }
    expect(server.puts).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2000);
    expect(server.puts).toHaveLength(1);
    expect(server.puts[0].markdown).toBe('abc');
  });
  it('persists every edit before it is sent (survives an app kill)', async () => {
    const sync = make();
    await sync.open(ID);
    await sync.edit(ID, 'typed offline');
    const stored = JSON.parse((await kv.get('spreix.notes.rec-1'))!);
    expect(stored).toMatchObject({ markdown: 'typed offline', dirty: true });
  });
  it('an edit made while a save is in flight is not lost and is sent next', async () => {
    const sync = make();
    await sync.open(ID);
    let release!: () => void;
    const original = server.put.bind(server);
    let first = true;
    server.put = async (...a) => { if (first) { first = false; await new Promise<void>((r) => { release = r; }); } return original(...a); };
    await sync.edit(ID, 'first');
    await vi.advanceTimersByTimeAsync(2000);
    await sync.edit(ID, 'second');
    release();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(server.note.markdown).toBe('second');
    expect(sync.getSnapshot(ID)).toMatchObject({ markdown: 'second', status: 'synced' });
  });
  it('typing back to the saved text is not an unsent change', async () => {
    server.note = { markdown: 'same', etag: '"a"', updatedAt: null };
    const sync = make();
    await sync.open(ID);
    await sync.edit(ID, 'same!');
    await sync.edit(ID, 'same');
    await vi.advanceTimersByTimeAsync(5000);
    expect(server.puts).toHaveLength(0);
    expect(sync.getSnapshot(ID)!.status).toBe('synced');
  });
});

describe('offline and failures', () => {
  it('queues while offline, shows "not synced", retries with backoff, and finishes when the network returns', async () => {
    const sync = make();
    await sync.open(ID);
    server.offline = true;
    await sync.edit(ID, 'offline text');
    await vi.advanceTimersByTimeAsync(2000);
    expect(sync.getSnapshot(ID)).toMatchObject({ status: 'not_synced' });
    expect(sync.getSnapshot(ID)!.detail).toMatch(/offline/);
    await vi.advanceTimersByTimeAsync(5000); // first retry, still offline
    expect(sync.getSnapshot(ID)!.status).toBe('not_synced');
    server.offline = false;
    await vi.advanceTimersByTimeAsync(15000); // second retry
    expect(sync.getSnapshot(ID)).toMatchObject({ markdown: 'offline text', status: 'synced' });
    expect(server.note.markdown).toBe('offline text');
  });
  it('pushAll (network back / app resumed) sends immediately without waiting for backoff', async () => {
    const sync = make();
    await sync.open(ID);
    server.offline = true;
    await sync.edit(ID, 'x');
    await vi.advanceTimersByTimeAsync(2000);
    server.offline = false;
    await sync.pushAll();
    expect(server.note.markdown).toBe('x');
  });
  it('unsent edits survive a restart and are sent on the next open', async () => {
    const a = make();
    await a.open(ID);
    server.offline = true;
    await a.edit(ID, 'kept');
    server.offline = false;
    const b = make(); // new process
    await b.open(ID);
    await flush();
    expect(server.note.markdown).toBe('kept');
  });
  it('a server rejection that retrying cannot fix is an error, not an endless retry', async () => {
    const sync = make();
    await sync.open(ID);
    server.failWith = new ApiProblem('Notes too large', 413, 'E3131');
    await sync.edit(ID, 'x');
    await vi.advanceTimersByTimeAsync(2000);
    expect(sync.getSnapshot(ID)).toMatchObject({ status: 'error', detail: 'Notes too large' });
    const before = server.puts.length;
    await vi.advanceTimersByTimeAsync(120000);
    expect(server.puts.length).toBe(before);
  });
  it('a 401 asks to sign in and keeps retrying (the session may come back)', async () => {
    const sync = make();
    await sync.open(ID);
    server.failWith = new ApiProblem('Authentication required', 401, 'E2001');
    await sync.edit(ID, 'x');
    await vi.advanceTimersByTimeAsync(2000);
    expect(sync.getSnapshot(ID)).toMatchObject({ status: 'not_synced', detail: 'Sign in again to sync your notes' });
    server.failWith = null;
    await vi.advanceTimersByTimeAsync(5000);
    expect(sync.getSnapshot(ID)!.status).toBe('synced');
  });
  it('a 5xx is retried; 429 too', async () => {
    const sync = make();
    await sync.open(ID);
    server.failWith = new ApiProblem('Busy', 429, 'E4290');
    await sync.edit(ID, 'x');
    await vi.advanceTimersByTimeAsync(2000);
    expect(sync.getSnapshot(ID)!.status).toBe('not_synced');
    server.failWith = null;
    await vi.advanceTimersByTimeAsync(5000);
    expect(sync.getSnapshot(ID)!.status).toBe('synced');
  });
  it('too-large notes are kept locally, never sent, and say why', async () => {
    const sync = make();
    await sync.open(ID);
    await sync.edit(ID, 'é'.repeat(MAX_NOTES_BYTES / 2 + 1)); // 2 bytes each: one over the cap
    await vi.advanceTimersByTimeAsync(5000);
    expect(server.puts).toHaveLength(0);
    expect(sync.getSnapshot(ID)).toMatchObject({ status: 'error' });
    expect(sync.getSnapshot(ID)!.detail).toMatch(/too large/);
    await sync.edit(ID, 'é'.repeat(MAX_NOTES_BYTES / 2)); // exactly at the cap is accepted
    await vi.advanceTimersByTimeAsync(2000);
    expect(server.puts).toHaveLength(1);
  });
  it('null characters are refused locally', async () => {
    const sync = make();
    await sync.open(ID);
    await sync.edit(ID, 'a\u0000b');
    expect(sync.getSnapshot(ID)).toMatchObject({ status: 'error' });
    expect(server.puts).toHaveLength(0);
  });
});

describe('conflicts', () => {
  async function conflicted() {
    server.note = { markdown: 'base', etag: '"a"', updatedAt: null };
    const sync = make();
    await sync.open(ID);
    server.note = { markdown: 'theirs from laptop', etag: '"b"', updatedAt: '2026-10-20T09:00:00Z' };
    await sync.edit(ID, 'mine from phone');
    await vi.advanceTimersByTimeAsync(2000);
    return sync;
  }
  it('keeps both versions on 412 and stops sending (never last-write-wins)', async () => {
    const sync = await conflicted();
    expect(sync.getSnapshot(ID)).toMatchObject({ status: 'conflict', markdown: 'mine from phone', server: { markdown: 'theirs from laptop', etag: '"b"' } });
    expect(server.note.markdown).toBe('theirs from laptop');
    const puts = server.puts.length;
    await vi.advanceTimersByTimeAsync(120000);
    expect(server.puts.length).toBe(puts);
  });
  it('typing is refused while a conflict is open (it would hide one version)', async () => {
    const sync = await conflicted();
    await expect(sync.edit(ID, 'more')).rejects.toThrow(/Resolve the conflict/);
  });
  it('the conflict survives an app restart', async () => {
    await conflicted();
    const again = await make().open(ID);
    expect(again).toMatchObject({ status: 'conflict', server: { markdown: 'theirs from laptop' } });
  });
  it('"mine" overwrites the server copy on purpose, using the server\'s newest ETag', async () => {
    const sync = await conflicted();
    await sync.resolve(ID, 'mine');
    expect(server.note.markdown).toBe('mine from phone');
    expect(server.puts.at(-1)!.pre).toEqual({ ifMatch: '"b"' });
    expect(sync.getSnapshot(ID)!.status).toBe('synced');
  });
  it('"theirs" drops local edits and adopts the server text without writing', async () => {
    const sync = await conflicted();
    const puts = server.puts.length;
    await sync.resolve(ID, 'theirs');
    expect(sync.getSnapshot(ID)).toMatchObject({ markdown: 'theirs from laptop', status: 'synced' });
    expect(server.puts.length).toBe(puts);
  });
  it('a merged text is saved on top of the server version', async () => {
    const sync = await conflicted();
    await sync.resolve(ID, { merged: 'both texts' });
    expect(server.note.markdown).toBe('both texts');
  });
  it('if the server changes again before the choice is sent, it conflicts again instead of overwriting', async () => {
    const sync = await conflicted();
    server.note = { markdown: 'third writer', etag: '"c"', updatedAt: null };
    await sync.resolve(ID, 'mine');
    expect(sync.getSnapshot(ID)).toMatchObject({ status: 'conflict', server: { markdown: 'third writer' } });
    expect(server.note.markdown).toBe('third writer');
  });
  it('identical text on both sides resolves silently', async () => {
    server.note = { markdown: 'base', etag: '"a"', updatedAt: null };
    const sync = make();
    await sync.open(ID);
    server.note = { markdown: 'same edit', etag: '"b"', updatedAt: null };
    await sync.edit(ID, 'same edit');
    await vi.advanceTimersByTimeAsync(2000);
    expect(sync.getSnapshot(ID)).toMatchObject({ status: 'synced', markdown: 'same edit' });
  });
  it('resolve without a conflict is an error', async () => {
    const sync = make();
    await sync.open(ID);
    await expect(sync.resolve(ID, 'mine')).rejects.toThrow(/no conflict/);
  });
  it('a first write loses cleanly to a note written elsewhere in the meantime', async () => {
    const sync = make();
    await sync.open(ID); // server had no note
    server.note = { markdown: 'written on laptop', etag: '"z"', updatedAt: null };
    await sync.edit(ID, 'written on phone');
    await vi.advanceTimersByTimeAsync(2000);
    expect(sync.getSnapshot(ID)).toMatchObject({ status: 'conflict', server: { markdown: 'written on laptop' } });
  });
});

describe('subscription', () => {
  it('notifies listeners on status changes and stops after unsubscribe', async () => {
    const sync = make();
    const cb = vi.fn();
    await sync.open(ID);
    const off = sync.subscribe(ID, cb);
    await sync.edit(ID, 'x');
    expect(cb).toHaveBeenCalled();
    off();
    cb.mockClear();
    await vi.advanceTimersByTimeAsync(2000);
    expect(cb).not.toHaveBeenCalled();
  });
});

describe('typing responsiveness', () => {
  it('the snapshot already holds the typed text when edit() is called, before storage finishes', async () => {
    let slowWrites = false;
    const slow: KeyValueStore = { ...kv, set: (k, v) => (slowWrites ? new Promise((r) => setTimeout(() => void kv.set(k, v).then(r), 50)) : kv.set(k, v)) };
    const sync = new NotesSync(slow, server, { debounceMs: 2000 });
    await sync.open(ID);
    slowWrites = true;
    const pending = sync.edit(ID, 'abc');
    expect(sync.getSnapshot(ID)!.markdown).toBe('abc');
    await vi.advanceTimersByTimeAsync(60);
    await pending;
  });
});
