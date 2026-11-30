// @vitest-environment node
/**
 * The REAL engine, queue and API client against the contract mock (which enforces the spec's rules: consent gate,
 * idempotent init/create/complete, ETag-checked completion, content sniff, size cap). The only fakes are the storage
 * uploader's transport (a real HTTP PUT of a real file slice, like the native implementations) and the clock.
 */
import { mkdtemp, open, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { boot, consentBody, m4a, MOCK_DEVICE_TOKEN, type Mock } from '../../../mock-server/harness';
import { setTokenProvider } from '@/lib/http';
import { createMemoryKv } from '@/native/kv';
import { nativeApi, ApiProblem, type NativeApi } from '@/native/upload/api';
import { UploadEngine, UploadHttpError, type FileSystemPort, type Progress, type Uploader } from '@/native/upload/engine';
import { RecordingQueue, type LocalRecording } from '@/native/upload/queue';

const PART = 4096;
let mock: Mock;
let dir: string;

beforeEach(async () => {
  mock = await boot({ partSizeBytes: PART, minPartBytes: 1024, maxBytes: 100_000 });
  vi.stubEnv('VITE_API_BASE_URL', mock.base);
  setTokenProvider({ getToken: async () => MOCK_DEVICE_TOKEN });
  dir = await mkdtemp(join(tmpdir(), 'spreix-engine-'));
});
afterEach(async () => {
  mock.close();
  setTokenProvider(null);
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

/** Streams a real slice of a real file to the presigned URL, exactly as the Android/Electron implementations do. */
const realUploader = (calls: number[] = []): Uploader => ({
  async uploadPart({ url, filePath, offset, length }) {
    calls.push(Math.floor(offset / PART) + 1);
    const fd = await open(filePath, 'r');
    const buf = Buffer.alloc(length);
    await fd.read(buf, 0, length, offset);
    await fd.close();
    const res = await fetch(url, { method: 'PUT', body: new Uint8Array(buf) });
    if (!res.ok) throw new UploadHttpError(res.status);
    return { etag: res.headers.get('etag')! };
  },
});
const nodeFs: FileSystemPort = {
  size: async (p) => (await stat(p)).size,
  remove: async (p) => { await rm(p, { force: true }); },
};

async function newRecording(queue: RecordingQueue, bytes = 10_000, over: Partial<LocalRecording> = {}): Promise<LocalRecording> {
  const filePath = join(dir, `${crypto.randomUUID()}.m4a`);
  await writeFile(filePath, m4a(bytes));
  const now = new Date().toISOString();
  const rec: LocalRecording = {
    clientRecordingId: crypto.randomUUID(), source: 'mobile', title: 'Hallway chat', startedAt: now, contentType: 'audio/mp4',
    durationMs: 61_500, filePath, consent: consentBody() as LocalRecording['consent'], consentSent: false, parts: [],
    state: 'saved', attempts: 0, createdAt: now, updatedAt: now, ...over,
  };
  await queue.put(rec);
  return rec;
}

function setup(over: { uploader?: Uploader; api?: NativeApi; queue?: RecordingQueue; kv?: ReturnType<typeof createMemoryKv>; sleeps?: number[]; progress?: Progress[]; maxPartAttempts?: number } = {}) {
  const kv = over.kv ?? createMemoryKv();
  const queue = over.queue ?? new RecordingQueue(kv);
  const sleeps = over.sleeps ?? [];
  const engine = new UploadEngine({
    api: over.api ?? nativeApi, uploader: over.uploader ?? realUploader(), fs: nodeFs, queue,
    sleep: async (ms) => void sleeps.push(ms), random: () => 0.5, maxPartAttempts: over.maxPartAttempts ?? 5,
    onProgress: over.progress ? (p) => over.progress!.push(p) : undefined,
  });
  return { engine, queue, kv, sleeps };
}

const serverView = async (id: string) => (await mock.call('GET', `/api/recordings/${id}`)).json;

describe('happy path', () => {
  it('creates, sends consent once, uploads every part, completes, and only then deletes the file', async () => {
    const calls: number[] = [];
    const progress: Progress[] = [];
    const { engine, queue } = setup({ uploader: realUploader(calls), progress });
    const rec = await newRecording(queue, 10_000);
    const done = await engine.process(rec.clientRecordingId);

    expect(done.state).toBe('done');
    expect(done.error).toBeUndefined();
    expect(calls.sort()).toEqual([1, 2, 3]);
    expect(existsSync(rec.filePath!)).toBe(false);
    expect(done.filePath).toBeUndefined();
    const server = await serverView(done.serverId!);
    expect(server).toMatchObject({ status: 'processing', durationSeconds: 62, source: 'mobile' });
    expect(server.consentNotices).toHaveLength(1);
    expect(server.consentNotices[0].message).toBe('This conversation is being recorded.');
    const bytes = progress.map((p) => p.uploadedBytes);
    expect(bytes).toEqual([...bytes].sort((a, b) => a - b));
    expect(bytes.at(-1)).toBe(m4a(10_000).length);
  });

  it('a recording whose single part is below the part size uploads as one part', async () => {
    const calls: number[] = [];
    const { engine, queue } = setup({ uploader: realUploader(calls) });
    const rec = await newRecording(queue, 1_000);
    expect((await engine.process(rec.clientRecordingId)).state).toBe('done');
    expect(calls).toEqual([1]);
  });

  it('joins an in-flight run instead of starting a second one', async () => {
    const calls: number[] = [];
    const { engine, queue } = setup({ uploader: realUploader(calls) });
    const rec = await newRecording(queue, 10_000);
    const [a, b] = await Promise.all([engine.process(rec.clientRecordingId), engine.process(rec.clientRecordingId)]);
    expect(a.state).toBe('done');
    expect(b.clientRecordingId).toBe(a.clientRecordingId);
    expect(calls).toHaveLength(3);
  });

  it('is a no-op for an already-done recording (no network, no duplicate)', async () => {
    const { engine, queue } = setup();
    const rec = await newRecording(queue, 10_000);
    const first = await engine.process(rec.clientRecordingId);
    const spy = vi.spyOn(nativeApi, 'createRecording');
    const again = await engine.process(rec.clientRecordingId);
    expect(again.state).toBe('done');
    expect(spy).not.toHaveBeenCalled();
    expect(again.serverId).toBe(first.serverId);
  });
});

describe('crash safety and resume', () => {
  it('after a kill mid-upload, a new engine on the same queue uploads ONLY the missing parts', async () => {
    const kv = createMemoryKv();
    const queue = new RecordingQueue(kv);
    const rec = await newRecording(queue, 10_000);

    // "Process dies" after the first part is safely in storage: every later upload attempt throws.
    let first = true;
    const real = realUploader();
    const dying: Uploader = { uploadPart: async (a) => { if (first) { first = false; return real.uploadPart(a); } throw new Error('process killed'); } };
    const a = setup({ uploader: dying, queue, kv, maxPartAttempts: 1 });
    const interrupted = await a.engine.process(rec.clientRecordingId);
    expect(interrupted.state).toBe('failed');
    expect(interrupted.error?.retryable).toBe(true);
    expect(interrupted.parts.map((p) => p.partNumber)).toEqual([1]);

    const calls: number[] = [];
    const b = setup({ uploader: realUploader(calls), queue, kv });
    const done = await b.engine.process(rec.clientRecordingId);
    expect(done.state).toBe('done');
    expect(calls.sort()).toEqual([2, 3]); // part 1 was NOT re-sent
  });

  it('trusts the server over local memory: parts that reached storage but were never recorded locally are not re-sent', async () => {
    const kv = createMemoryKv();
    const queue = new RecordingQueue(kv);
    const rec = await newRecording(queue, 10_000);
    // Parts reach storage for real, but the process "dies" before the queue learns of them (the PUT succeeds, the save never happens).
    // With the default concurrency of 2, parts 1 and 2 are both in flight.
    const real = realUploader();
    const lossy: Uploader = { uploadPart: async (a) => { await real.uploadPart(a); throw new Error('killed before saving the ETag'); } };
    const a = setup({ uploader: lossy, queue, kv, maxPartAttempts: 1 });
    await a.engine.process(rec.clientRecordingId);
    const afterCrash = await queue.get(rec.clientRecordingId);
    expect(afterCrash!.parts).toEqual([]); // local memory knows nothing...
    const onServer = (await mock.call('GET', `/api/recordings/${afterCrash!.serverId}/upload/status`)).json.data.parts;
    expect(onServer.map((p: { partNumber: number }) => p.partNumber).sort()).toEqual([1, 2]); // ...but storage has parts 1 and 2

    const calls: number[] = [];
    const b = setup({ uploader: realUploader(calls), queue, kv });
    expect((await b.engine.process(rec.clientRecordingId)).state).toBe('done');
    expect(calls).toEqual([3]); // only the part storage did not have
  });

  it('a stale local serverId (server forgot the recording) heals itself idempotently', async () => {
    const { engine, queue } = setup();
    const rec = await newRecording(queue, 10_000, { serverId: '00000000-0000-4000-8000-00000000dead', consentSent: true });
    const done = await engine.process(rec.clientRecordingId);
    expect(done.state).toBe('done');
    expect(done.serverId).not.toBe('00000000-0000-4000-8000-00000000dead');
    expect((await serverView(done.serverId!)).consentNotices).toHaveLength(1); // consent was re-sent for the new server record
  });

  it('create is idempotent: running the same entry after losing serverId does not make a second server recording', async () => {
    const { engine, queue } = setup();
    const rec = await newRecording(queue, 10_000);
    await engine.process(rec.clientRecordingId);
    const before = (await mock.call('GET', '/api/recordings')).json.data.filter((r: { source: string }) => r.source === 'mobile').length;
    await queue.update(rec.clientRecordingId, (r) => { r.state = 'saved'; r.serverId = undefined; r.consentSent = false; r.parts = []; r.filePath = join(dir, 'again.m4a'); });
    await writeFile(join(dir, 'again.m4a'), m4a(10_000));
    await engine.process(rec.clientRecordingId);
    const after = (await mock.call('GET', '/api/recordings')).json.data.filter((r: { source: string }) => r.source === 'mobile').length;
    expect(after).toBe(before);
  });
});

describe('failures are loud and classified', () => {
  it('retries transient network errors with exponential backoff (jitter pinned) and then succeeds', async () => {
    let failures = 2;
    const real = realUploader();
    const flaky: Uploader = { uploadPart: async (a) => { if (a.offset === 0 && failures-- > 0) throw new TypeError('network down'); return real.uploadPart(a); } };
    const sleeps: number[] = [];
    const { engine, queue } = setup({ uploader: flaky, sleeps });
    const rec = await newRecording(queue, 10_000);
    expect((await engine.process(rec.clientRecordingId)).state).toBe('done');
    expect(sleeps).toEqual([1000, 2000]);
  });

  it('after exhausting retries the entry is failed + retryable with a next-retry time; resumeAll respects it, and a manual resume finishes', async () => {
    let allow = false;
    const real = realUploader();
    const down: Uploader = { uploadPart: async (a) => { if (!allow) throw new TypeError('offline'); return real.uploadPart(a); } };
    const { engine, queue } = setup({ uploader: down, maxPartAttempts: 2 });
    const rec = await newRecording(queue, 10_000);
    const failed = await engine.process(rec.clientRecordingId);
    expect(failed).toMatchObject({ state: 'failed', error: { retryable: true } });
    expect(Date.parse(failed.nextRetryAt!)).toBeGreaterThan(Date.now());
    expect(failed.error!.message).toMatch(/failed 2 times/);

    expect(await engine.resumeAll()).toEqual([]); // still backing off
    const wait = await engine.msUntilNextRetry();
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(15 * 60_000);
    allow = true;
    const resumed = await engine.resumeAll({ ignoreBackoff: true });
    expect(resumed.map((r) => r.state)).toEqual(['done']);
    expect(await engine.msUntilNextRetry()).toBeNull(); // nothing left waiting on a timer
  });

  it('re-signs and retries when a presigned URL has expired (403)', async () => {
    const real = realUploader();
    let first = true;
    const expiring: Uploader = { uploadPart: async (a) => { if (first) { first = false; throw new UploadHttpError(403); } return real.uploadPart(a); } };
    const partsSpy = vi.spyOn(nativeApi, 'uploadParts');
    const { engine, queue } = setup({ uploader: expiring });
    const rec = await newRecording(queue, 1_000);
    expect((await engine.process(rec.clientRecordingId)).state).toBe('done');
    expect(partsSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
    partsSpy.mockRestore();
  });

  it('a storage 400 is NOT retryable and says so', async () => {
    const refusing: Uploader = { uploadPart: async () => { throw new UploadHttpError(400); } };
    const { engine, queue } = setup({ uploader: refusing });
    const rec = await newRecording(queue, 1_000);
    const r = await engine.process(rec.clientRecordingId);
    expect(r).toMatchObject({ state: 'failed', error: { retryable: false, code: 'UPLOAD_REFUSED' } });
    expect(r.nextRetryAt).toBeUndefined();
  });

  it('quota exhausted at create: failed, not retryable, QUOTA_EXCEEDED with the upgrade URL', async () => {
    mock.close();
    mock = await boot({ quotaExhausted: true });
    vi.stubEnv('VITE_API_BASE_URL', mock.base);
    const { engine, queue } = setup();
    const rec = await newRecording(queue, 1_000);
    const r = await engine.process(rec.clientRecordingId);
    expect(r).toMatchObject({ state: 'failed', error: { code: 'QUOTA_EXCEEDED', retryable: false, upgradeUrl: 'https://notetaker.example.test/upgrade' } });
    expect(r.error!.message).toContain('meeting limit');
  });

  it('refuses to touch the network without an acknowledged notice (CONSENT_MISSING) and creates nothing on the server', async () => {
    const createSpy = vi.spyOn(nativeApi, 'createRecording');
    const { engine, queue } = setup();
    const rec = await newRecording(queue, 1_000, { consent: undefined });
    const r = await engine.process(rec.clientRecordingId);
    expect(r).toMatchObject({ state: 'failed', error: { code: 'CONSENT_MISSING', retryable: false } });
    expect(createSpy).not.toHaveBeenCalled();
    createSpy.mockRestore();
  });

  it.each([
    ['FILE_MISSING', { filePath: undefined }],
    ['NO_DURATION', { durationMs: undefined }],
  ])('%s fails fast without network calls', async (code, over) => {
    const createSpy = vi.spyOn(nativeApi, 'createRecording');
    const { engine, queue } = setup();
    const rec = await newRecording(queue, 1_000, over as Partial<LocalRecording>);
    expect((await engine.process(rec.clientRecordingId)).error).toMatchObject({ code, retryable: false });
    expect(createSpy).not.toHaveBeenCalled();
    createSpy.mockRestore();
  });

  it('an empty or unreadable file fails (never uploads zero bytes)', async () => {
    const { engine, queue } = setup();
    const empty = await newRecording(queue, 1_000);
    await writeFile(empty.filePath!, Buffer.alloc(0));
    expect((await engine.process(empty.clientRecordingId)).error).toMatchObject({ code: 'FILE_EMPTY', retryable: false });
    const gone = await newRecording(queue, 1_000);
    await rm(gone.filePath!);
    expect((await engine.process(gone.clientRecordingId)).error).toMatchObject({ code: 'FILE_UNREADABLE', retryable: false });
  });

  it('a file that is not the declared container is rejected by the server (E1014) and kept for the user, not deleted', async () => {
    const { engine, queue } = setup();
    const rec = await newRecording(queue, 1_000);
    await writeFile(rec.filePath!, Buffer.from('definitely not an mp4 container'));
    const r = await engine.process(rec.clientRecordingId);
    expect(r).toMatchObject({ state: 'failed', error: { code: 'E1014', retryable: false } });
    expect(existsSync(rec.filePath!)).toBe(true);
  });

  it('reconciles when the server says the parts differ at complete time (E3114) instead of failing', async () => {
    let tampered = false;
    const api: NativeApi = {
      ...nativeApi,
      uploadComplete: async (id, parts, ms) => {
        if (!tampered) { tampered = true; return nativeApi.uploadComplete(id, parts.map((p) => ({ ...p, etag: '"stale"' })), ms); }
        return nativeApi.uploadComplete(id, parts, ms);
      },
    };
    const { engine, queue } = setup({ api });
    const rec = await newRecording(queue, 10_000);
    expect((await engine.process(rec.clientRecordingId)).state).toBe('done');
    expect(tampered).toBe(true);
  });

  it('a 401 is retryable after sign-in (the recording is safe), with a message that says what to do', async () => {
    const api: NativeApi = { ...nativeApi, createRecording: async () => { throw new ApiProblem('Authentication required', 401, 'E2001'); } };
    const { engine, queue } = setup({ api });
    const rec = await newRecording(queue, 1_000);
    const r = await engine.process(rec.clientRecordingId);
    expect(r).toMatchObject({ state: 'failed', error: { code: 'AUTH_REQUIRED', retryable: true } });
    expect(r.error!.message).toMatch(/Sign in again/);
    expect(existsSync(rec.filePath!)).toBe(true);
  });

  it('never marks done when complete is refused', async () => {
    const api: NativeApi = { ...nativeApi, uploadComplete: async () => { throw new ApiProblem('boom', 502, 'E5002'); } };
    const { engine, queue } = setup({ api });
    const rec = await newRecording(queue, 1_000);
    const r = await engine.process(rec.clientRecordingId);
    expect(r).toMatchObject({ state: 'failed', error: { retryable: true } });
    expect(existsSync(rec.filePath!)).toBe(true); // the file is the only copy until the server accepts it
  });
});

describe('discard', () => {
  it('aborts the server upload and deletes the local file', async () => {
    const real = realUploader();
    const slow: Uploader = { uploadPart: async (a) => { await real.uploadPart(a); throw new TypeError('then offline'); } };
    const { engine, queue } = setup({ uploader: slow, maxPartAttempts: 1 });
    const rec = await newRecording(queue, 10_000);
    await engine.process(rec.clientRecordingId);
    await engine.discard(rec.clientRecordingId);
    const after = await queue.get(rec.clientRecordingId);
    expect(after).toMatchObject({ state: 'aborted' });
    expect(existsSync(rec.filePath!)).toBe(false);
    expect((await mock.call('GET', `/api/recordings/${after!.serverId}`)).json.status).toBe('failed');
  });
  it('is loud when the server cannot be told (the local file is kept)', async () => {
    const real = realUploader();
    const down: Uploader = { uploadPart: async (a) => { await real.uploadPart(a); throw new TypeError('offline'); } };
    const api: NativeApi = { ...nativeApi, uploadAbort: async () => { throw new ApiProblem('Could not reach the server', 0, null); } };
    const { engine, queue } = setup({ uploader: down, api, maxPartAttempts: 1 });
    const rec = await newRecording(queue, 10_000);
    await engine.process(rec.clientRecordingId);
    await expect(engine.discard(rec.clientRecordingId)).rejects.toThrow(/Could not reach/);
    expect(existsSync(rec.filePath!)).toBe(true);
    expect((await queue.get(rec.clientRecordingId))!.state).not.toBe('aborted');
  });
  it('is a no-op for an unknown id', async () => {
    const { engine } = setup();
    await expect(engine.discard('does-not-exist')).resolves.toBeUndefined();
  });
});

describe('queue', () => {
  it('announces every change (put, update, remove) and stops after unsubscribe', async () => {
    const queue = new RecordingQueue(createMemoryKv());
    let n = 0;
    const off = queue.onChange(() => n++);
    const rec = await newRecording(queue, 100);
    await queue.update(rec.clientRecordingId, (r) => { r.title = 'x'; });
    await queue.remove(rec.clientRecordingId);
    expect(n).toBe(3);
    off();
    await newRecording(queue, 100);
    expect(n).toBe(3);
  });
  it('serialises concurrent updates to one entry without losing any', async () => {
    const queue = new RecordingQueue(createMemoryKv());
    const rec = await newRecording(queue, 100);
    await Promise.all(Array.from({ length: 25 }, (_, i) => queue.update(rec.clientRecordingId, (r) => { r.attempts += 1; r.title = `t${i}`; })));
    expect((await queue.get(rec.clientRecordingId))!.attempts).toBe(25);
  });
  it('never silently discards a corrupt entry: get throws, list reports the key', async () => {
    const kv = createMemoryKv();
    const queue = new RecordingQueue(kv);
    await kv.set('spreix.rec.bad', '{not json');
    const good = await newRecording(queue, 100);
    await expect(queue.get('bad')).rejects.toThrow(/corrupt/);
    const { recordings, corruptKeys } = await queue.list();
    expect(corruptKeys).toEqual(['spreix.rec.bad']);
    expect(recordings.map((r) => r.clientRecordingId)).toEqual([good.clientRecordingId]);
    expect(await kv.get('spreix.rec.bad')).toBe('{not json'); // still there
  });
  it('rejects an update for a missing entry loudly', async () => {
    const queue = new RecordingQueue(createMemoryKv());
    await expect(queue.update('nope', () => undefined)).rejects.toThrow(/No local recording/);
  });
});

describe('slow connections are paused, not ground through', () => {
  const T0 = 1_000_000;
  /** Real storage uploads, but each part "takes" `perPartMs` on a fake clock the engine reads. */
  function slowSetup(perPartMs: number, deps: Partial<ConstructorParameters<typeof UploadEngine>[0]> = {}) {
    let t = T0;
    const calls: number[] = [];
    const real = realUploader(calls);
    const uploader: Uploader = { uploadPart: async (a) => { t += perPartMs; return real.uploadPart(a); } };
    const queue = new RecordingQueue(createMemoryKv());
    const engine = new UploadEngine({
      api: nativeApi, uploader, fs: nodeFs, queue, sleep: async () => undefined, random: () => 0.5, now: () => t,
      concurrency: 1, slowBytesPerSec: 8 * 1024, slowMinEtaMs: 1_000, slowRetryDelayMs: 10 * 60_000, slowMinSampleBytes: PART, ...deps,
    });
    return { engine, queue, calls, now: () => t };
  }

  it('pauses when the rate is low and the rest would take long: keeps finished parts, schedules a retry, says why', async () => {
    const { engine, queue, calls, now } = slowSetup(2_000); // 4 KiB per 2 s = 2 KiB/s
    const rec = await newRecording(queue, 40_000); // 10 parts
    const out = await engine.process(rec.clientRecordingId);
    expect(out.state).toBe('failed');
    expect(out.error).toMatchObject({ code: 'SLOW_CONNECTION', retryable: true });
    expect(out.error!.message).toMatch(/slow \(about 2 KB\/s\).*paused.*Retry now/);
    expect(Date.parse(out.nextRetryAt!)).toBe(now() + 10 * 60_000);
    expect(calls).toEqual([1]); // no new part after the verdict
    expect(out.parts.map((p) => p.partNumber)).toEqual([1]); // what went out is recorded, so it is not sent again
  });

  it('never pauses a fast connection', async () => {
    const { engine, queue } = slowSetup(1); // ~4 MB/s
    const rec = await newRecording(queue, 40_000);
    expect((await engine.process(rec.clientRecordingId)).state).toBe('done');
  });

  it('does not pause when the rest would finish soon anyway (the last part, or a short remainder)', async () => {
    const { engine, queue } = slowSetup(2_000, { slowMinEtaMs: 60 * 60_000 }); // any ETA under an hour is fine
    const rec = await newRecording(queue, 40_000);
    expect((await engine.process(rec.clientRecordingId)).state).toBe('done');
  });

  it('does not judge on too little data', async () => {
    const { engine, queue } = slowSetup(2_000, { slowMinSampleBytes: 1024 * 1024 });
    const rec = await newRecording(queue, 40_000);
    expect((await engine.process(rec.clientRecordingId)).state).toBe('done');
  });

  it('"Retry now" uploads anyway, resumes without resending the finished part, and the bypass lasts one attempt', async () => {
    const { engine, queue, calls } = slowSetup(2_000);
    const rec = await newRecording(queue, 40_000);
    await engine.process(rec.clientRecordingId);
    expect(calls).toEqual([1]);
    const done = await engine.retry(rec.clientRecordingId);
    expect(done.state).toBe('done');
    expect(calls.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); // part 1 sent once
    expect(done.uploadEvenIfSlow).toBeUndefined();
  });

  it('an automatic retry (not the person) is judged again and pauses again', async () => {
    const { engine, queue } = slowSetup(2_000);
    const rec = await newRecording(queue, 40_000);
    await engine.process(rec.clientRecordingId);
    const again = await engine.process(rec.clientRecordingId); // what the retry timer does
    expect(again.error).toMatchObject({ code: 'SLOW_CONNECTION' });
    expect(again.parts.length).toBe(2);
  });
});
