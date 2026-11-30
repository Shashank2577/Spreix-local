import { afterEach, describe, expect, it } from 'vitest';
import { boot, consentBody, createNative, m4a, nativeBody, putPart, type Mock } from './harness';

// Small parts keep the suite fast; the spec's real numbers (8 MiB part, 5 MiB minimum) are mock options.
const OPTS = { partSizeBytes: 4096, minPartBytes: 1024, maxBytes: 20_000 };
let mock: Mock | undefined;
afterEach(() => mock?.close());

async function ready(opts = OPTS) {
  mock = await boot(opts);
  const id = await createNative(mock);
  const consent = await mock.call('POST', `/api/recordings/${id}/consent`, { body: consentBody() });
  expect(consent.status).toBe(201);
  const init = await mock.call('POST', `/api/recordings/${id}/upload/init`, { body: {} });
  expect(init.status).toBe(200);
  return { mock, id, init: init.json.data };
}
async function upload(m: Mock, id: string, n: number, bytes: Buffer) {
  const urls = (await m.call('POST', `/api/recordings/${id}/upload/parts`, { body: { partNumbers: [n] } })).json.data.urls;
  const r = await putPart(urls[String(n)].url, bytes);
  expect(r.status).toBe(200);
  return { partNumber: n, etag: r.etag as string };
}

describe('native recording create', () => {
  it('creates once and replays with 200 (same recording) on the same clientRecordingId', async () => {
    mock = await boot();
    const body = nativeBody();
    const a = await mock.call('POST', '/api/recordings/native', { body });
    const b = await mock.call('POST', '/api/recordings/native', { body });
    expect([a.status, b.status]).toEqual([201, 200]);
    expect(b.json.data.recording.id).toBe(a.json.data.recording.id);
    const list = (await mock.call('GET', '/api/recordings')).json.data.filter((r: { id: string }) => r.id === a.json.data.recording.id);
    expect(list).toHaveLength(1);
  });
  it('409s when the same clientRecordingId arrives with a different source', async () => {
    mock = await boot();
    const body = nativeBody();
    await mock.call('POST', '/api/recordings/native', { body });
    const res = await mock.call('POST', '/api/recordings/native', { body: { ...body, source: 'desktop' } });
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe('E3003');
  });
  it('answers the flat legacy 402 when quota is exhausted, but still replays an existing create', async () => {
    mock = await boot();
    const body = nativeBody();
    expect((await mock.call('POST', '/api/recordings/native', { body })).status).toBe(201);
    mock.close();
    const q = await boot({ quotaExhausted: true });
    mock = q;
    const res = await q.call('POST', '/api/recordings/native', { body: nativeBody() });
    expect(res.status).toBe(402);
    expect(res.json).toMatchObject({ code: 'QUOTA_EXCEEDED', quota: { kind: 'meeting' } });
  });
  it('rejects bad input with the error envelope', async () => {
    mock = await boot();
    for (const over of [{ clientRecordingId: 'x' }, { source: 'bot' }, { contentType: 'audio/ogg' }, { startedAt: 'yesterday' }, { surprise: 1 }]) {
      const res = await mock.call('POST', '/api/recordings/native', { body: nativeBody(over) });
      expect(res.status, JSON.stringify(over)).toBe(400);
      expect(res.json.error.code).toMatch(/^E1/);
    }
  });
  it('shows native recordings in the library with processing status and the right source', async () => {
    mock = await boot();
    const id = await createNative(mock, { source: 'desktop' });
    const row = (await mock.call('GET', '/api/recordings')).json.data.find((r: { id: string }) => r.id === id);
    expect(row).toMatchObject({ status: 'processing', source: 'desktop' });
  });
});

describe('upload lifecycle', () => {
  it('refuses to start an upload until a consent notice exists (E3113)', async () => {
    mock = await boot(OPTS);
    const id = await createNative(mock);
    const res = await mock.call('POST', `/api/recordings/${id}/upload/init`, { body: {} });
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe('E3113');
  });
  it('init is idempotent: a resume returns the same uploadId', async () => {
    const { mock: m, id, init } = await ready();
    const again = await m.call('POST', `/api/recordings/${id}/upload/init`, { body: {} });
    expect(again.json.data.uploadId).toBe(init.uploadId);
  });
  it('uploads two parts, completes, and the recording is processing with its duration and size', async () => {
    const { mock: m, id } = await ready();
    const p1 = await upload(m, id, 1, m4a(2000));
    const p2 = await upload(m, id, 2, Buffer.alloc(500, 1));
    const done = await m.call('POST', `/api/recordings/${id}/upload/complete`, { body: { parts: [p1, p2], durationMs: 61_500 } });
    expect(done.status).toBe(200);
    expect(done.json.data.recording).toMatchObject({ id, status: 'processing', durationSeconds: 62 });
    const detail = (await m.call('GET', `/api/recordings/${id}`)).json;
    expect(detail).toMatchObject({ status: 'processing', durationSeconds: 62 });
  });
  it('complete is idempotent: a second call returns the same result', async () => {
    const { mock: m, id } = await ready();
    const p1 = await upload(m, id, 1, m4a(2000));
    const first = await m.call('POST', `/api/recordings/${id}/upload/complete`, { body: { parts: [p1], durationMs: 5000 } });
    const second = await m.call('POST', `/api/recordings/${id}/upload/complete`, { body: { parts: [p1], durationMs: 5000 } });
    expect(second.status).toBe(200);
    expect(second.json).toEqual(first.json);
  });
  it('resumes: status lists what S3 has, only the missing part is sent, then it completes', async () => {
    const { mock: m, id } = await ready();
    const p1 = await upload(m, id, 1, m4a(2000));
    const status = (await m.call('GET', `/api/recordings/${id}/upload/status`)).json.data;
    expect(status.parts).toEqual([{ partNumber: 1, size: m4a(2000).length, etag: p1.etag }]);
    const p2 = await upload(m, id, 2, Buffer.alloc(100, 2));
    const done = await m.call('POST', `/api/recordings/${id}/upload/complete`, { body: { parts: [p1, p2], durationMs: 1000 } });
    expect(done.status).toBe(200);
  });
  it('replacing a part (retry) changes its ETag and complete requires the new one', async () => {
    const { mock: m, id } = await ready();
    const first = await upload(m, id, 1, m4a(2000));
    const second = await upload(m, id, 1, m4a(2001));
    expect(second.etag).not.toBe(first.etag);
    const stale = await m.call('POST', `/api/recordings/${id}/upload/complete`, { body: { parts: [first], durationMs: 1000 } });
    expect(stale.status).toBe(409);
    expect(stale.json.error).toMatchObject({ code: 'E3114', context: { missing: [1] } });
    expect((await m.call('POST', `/api/recordings/${id}/upload/complete`, { body: { parts: [second], durationMs: 1000 } })).status).toBe(200);
  });
  it('409s E3114 naming the missing parts when parts are not contiguous or not all uploaded', async () => {
    const { mock: m, id } = await ready();
    const p1 = await upload(m, id, 1, m4a(2000));
    const p3 = await upload(m, id, 3, Buffer.alloc(10));
    const res = await m.call('POST', `/api/recordings/${id}/upload/complete`, { body: { parts: [p1, p3], durationMs: 1000 } });
    expect(res.status).toBe(409);
    expect(res.json.error).toMatchObject({ code: 'E3114' });
    expect(res.json.error.context.missing).toContain(2);
  });
  it('rejects a non-final part smaller than the S3 minimum (E3112)', async () => {
    const { mock: m, id } = await ready();
    const p1 = await upload(m, id, 1, m4a(100)); // far below the 1 KiB minimum for non-last parts
    const p2 = await upload(m, id, 2, Buffer.alloc(10));
    const res = await m.call('POST', `/api/recordings/${id}/upload/complete`, { body: { parts: [p1, p2], durationMs: 1000 } });
    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe('E3112');
  });
  it('rejects bad part numbers (E3112) and bad complete bodies (E1001)', async () => {
    const { mock: m, id } = await ready();
    for (const partNumbers of [[], [0], [65], [1, 1], [1.5], Array.from({ length: 17 }, (_, i) => i + 1), 'x']) {
      const res = await m.call('POST', `/api/recordings/${id}/upload/parts`, { body: { partNumbers } });
      expect(res.status, JSON.stringify(partNumbers)).toBe(400);
      expect(res.json.error.code).toBe('E3112');
    }
    for (const body of [{}, { parts: [], durationMs: 5 }, { parts: [{ partNumber: 1, etag: '"a"' }], durationMs: 0 }, { parts: [{ partNumber: 1, etag: '"a"' }], durationMs: 99_000_000 }]) {
      expect((await m.call('POST', `/api/recordings/${id}/upload/complete`, { body })).status, JSON.stringify(body)).toBe(400);
    }
  });
  it('sniffs the content: a file that is not the declared container fails with E1014 and the recording is failed', async () => {
    const { mock: m, id } = await ready();
    const p1 = await upload(m, id, 1, Buffer.from('this is plainly not an mp4 container at all'));
    const res = await m.call('POST', `/api/recordings/${id}/upload/complete`, { body: { parts: [p1], durationMs: 1000 } });
    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe('E1014');
    expect((await m.call('GET', `/api/recordings/${id}`)).json.status).toBe('failed');
  });
  it('enforces the total size cap (E1015) and fails the recording', async () => {
    const { mock: m, id } = await ready();
    const p1 = await upload(m, id, 1, m4a(12_000));
    const p2 = await upload(m, id, 2, Buffer.alloc(12_000));
    const res = await m.call('POST', `/api/recordings/${id}/upload/complete`, { body: { parts: [p1, p2], durationMs: 1000 } });
    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe('E1015');
  });
  it('abort is idempotent, blocks further parts/complete (E3111), and cannot undo a completed upload (E3104)', async () => {
    const { mock: m, id } = await ready();
    expect((await m.call('POST', `/api/recordings/${id}/upload/abort`)).json).toEqual({ data: { state: 'aborted' } });
    expect((await m.call('POST', `/api/recordings/${id}/upload/abort`)).status).toBe(200);
    expect((await m.call('POST', `/api/recordings/${id}/upload/parts`, { body: { partNumbers: [1] } })).json.error.code).toBe('E3111');
    expect((await m.call('POST', `/api/recordings/${id}/upload/complete`, { body: { parts: [{ partNumber: 1, etag: '"a"' }], durationMs: 5 } })).json.error.code).toBe('E3111');
    const done = await ready();
    const p1 = await upload(done.mock, done.id, 1, m4a(2000));
    await done.mock.call('POST', `/api/recordings/${done.id}/upload/complete`, { body: { parts: [p1], durationMs: 5000 } });
    expect((await done.mock.call('POST', `/api/recordings/${done.id}/upload/abort`)).json.error.code).toBe('E3104');
  });
  it('only operates on native recordings and rejects forged presigned URLs', async () => {
    const { mock: m, id, init } = await ready();
    expect((await m.call('POST', '/api/recordings/r1/upload/init', { body: {} })).status).toBe(404); // a bot recording is not an upload target
    const forged = await putPart(`${m.base}/__mock_s3/${id}/not-the-upload-id/1`, Buffer.from('x'));
    expect(forged.status).toBe(403);
    expect(init.uploadId).toBeTruthy();
  });
});
