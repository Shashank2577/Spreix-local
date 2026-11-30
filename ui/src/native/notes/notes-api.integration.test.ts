import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { boot, MOCK_DEVICE_TOKEN, type Mock } from '../../../mock-server/harness';
import { setTokenProvider } from '@/lib/http';
import { createMemoryKv } from '@/native/kv';
import { NotesConflict, notesApi } from '@/native/notes/api';
import { NotesSync } from '@/native/notes/sync';

let mock: Mock;
beforeEach(async () => {
  mock = await boot();
  vi.stubEnv('VITE_API_BASE_URL', mock.base);
  setTokenProvider({ getToken: async () => MOCK_DEVICE_TOKEN });
});
afterEach(() => { mock.close(); setTokenProvider(null); vi.unstubAllEnvs(); });
const REC = 'r1';

describe('notesApi against the contract mock', () => {
  it('returns an explicit empty note when none was written', async () => {
    expect(await notesApi.get(REC)).toEqual({ markdown: '', etag: null, updatedAt: null });
  });
  it('first write with If-None-Match, update with the ETag, stale ETag raises NotesConflict carrying the current note', async () => {
    const a = await notesApi.put(REC, 'one', { ifNoneMatch: true });
    expect(a.etag).toBeTruthy();
    const b = await notesApi.put(REC, 'two', { ifMatch: a.etag! });
    expect(b.etag).not.toBe(a.etag);
    const err = await notesApi.put(REC, 'three', { ifMatch: a.etag! }).catch((e) => e);
    expect(err).toBeInstanceOf(NotesConflict);
    expect(err.current).toMatchObject({ markdown: 'two', etag: b.etag });
    const dup = await notesApi.put(REC, 'again', { ifNoneMatch: true }).catch((e) => e);
    expect(dup).toBeInstanceOf(NotesConflict);
  });
  it('maps 413 and 404 to ApiProblem with the server code', async () => {
    await expect(notesApi.put(REC, 'x'.repeat(256 * 1024 + 1), { ifNoneMatch: true })).rejects.toMatchObject({ status: 413, code: 'E3131' });
    await expect(notesApi.get('missing')).rejects.toMatchObject({ status: 404, code: 'E3101' });
  });
  it('end to end: two devices edit, the second gets a conflict with both versions and resolves it', async () => {
    const phone = new NotesSync(createMemoryKv(), notesApi, { debounceMs: 10 });
    const laptop = new NotesSync(createMemoryKv(), notesApi, { debounceMs: 10 });
    await phone.open(REC);
    await laptop.open(REC);
    await phone.edit(REC, 'phone note');
    await phone.push(REC);
    await laptop.edit(REC, 'laptop note');
    await laptop.push(REC);
    expect(laptop.getSnapshot(REC)).toMatchObject({ status: 'conflict', markdown: 'laptop note', server: { markdown: 'phone note' } });
    await laptop.resolve(REC, { merged: 'phone note\n\nlaptop note' });
    expect((await notesApi.get(REC)).markdown).toBe('phone note\n\nlaptop note');
    expect(laptop.getSnapshot(REC)!.status).toBe('synced');
  });
});
