// @vitest-environment node
/**
 * Every endpoint of docs/handoff/backend/openapi-native.yaml is exercised against the mock, and EVERY response (success and
 * error) is validated against the spec. If the mock and the spec drift, this fails. The apps are built against the mock,
 * so this is what makes the spec the real contract rather than a document.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { boot, consentBody, createNative, IDS, m4a, nativeBody, putPart, type CallInit, type Mock } from './harness';
import { operations, spec, validateRequest, validateResponse } from './openapi';

let mock: Mock;
beforeAll(async () => { // Default 8 MiB parts (the spec's number); only the S3 minimum is relaxed so the test can upload tiny files.
  mock = await boot({ minPartBytes: 1024 }); });
afterAll(() => mock.close());

const template = (path: string) => new RegExp('^' + path.replace(/\{[^}]+\}/g, '[^/]+') + '$');
const seen = new Map<string, Set<number>>();

/** Call the mock, find which spec operation the call belongs to, and fail loudly if the response is not what the spec says. */
async function call(method: string, path: string, init: CallInit = {}) {
  const res = await mock.call(method, path, init);
  const pathname = path.split('?')[0];
  const op = operations.find((o) => o.method === method && template(o.path).test(pathname));
  if (!op) return res; // an EXISTS endpoint: not part of this spec
  const verdict = validateResponse(op.operationId, res.status, res.status === 302 ? undefined : res.json);
  expect(verdict.errors, `${method} ${path} -> ${res.status} ${JSON.stringify(res.json)}`).toEqual([]);
  seen.set(op.operationId, (seen.get(op.operationId) ?? new Set()).add(res.status));
  return res;
}
/** Requests the apps send must be valid per the spec too. */
function request(operationId: string, body: unknown) {
  const v = validateRequest(operationId, body);
  expect(v.errors, `request body for ${operationId}`).toEqual([]);
  return body;
}

const verifier = 'v'.repeat(64);
const challenge = createHash('sha256').update(verifier).digest('base64url');

describe('contract: every NEW endpoint, every status the mock produces, validated against the OpenAPI', () => {
  it('device auth', async () => {
    const q = new URLSearchParams({ code_challenge: challenge, code_challenge_method: 'S256', state: 'state-abc123', redirect_uri: 'com.spreix.notetaker://auth', platform: 'android' });
    const start = await call('GET', `/api/auth/device/start?${q}`, { token: null });
    expect(start.status).toBe(302);
    const code = new URL(start.headers.get('location')!).searchParams.get('code')!;
    q.set('redirect_uri', 'https://evil.test/cb');
    expect((await call('GET', `/api/auth/device/start?${q}`, { token: null })).status).toBe(400);

    const grant = request('deviceToken', { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: 'com.spreix.notetaker://auth', platform: 'android', appVersion: '0.1.0' });
    const tokens = await call('POST', '/api/auth/device/token', { token: null, body: grant });
    expect(tokens.status).toBe(200);
    expect((await call('POST', '/api/auth/device/token', { token: null, body: grant })).status).toBe(400); // replayed code
    const rotated = await call('POST', '/api/auth/device/token', { token: null, body: request('deviceToken', { grant_type: 'refresh_token', refresh_token: tokens.json.refresh_token }) });
    expect(rotated.status).toBe(200);
    expect((await call('POST', '/api/auth/device/token', { token: null, body: { grant_type: 'password' } })).status).toBe(400);
    expect((await call('POST', '/api/auth/device/token', { token: null, body: {} })).status).toBe(400);
    expect((await call('DELETE', '/api/auth/device/current', { token: rotated.json.access_token })).status).toBe(200);
    expect((await call('DELETE', '/api/auth/device/current', { token: 'mock-device-token' })).status).toBe(400);
    expect((await call('GET', '/api/recordings/native', { token: null })).status).toBe(401);
  });

  it('native recording create, consent, upload, complete, abort', async () => {
    const body = request('createNativeRecording', nativeBody());
    const created = await call('POST', '/api/recordings/native', { body });
    expect(created.status).toBe(201);
    expect((await call('POST', '/api/recordings/native', { body })).status).toBe(200);
    expect((await call('POST', '/api/recordings/native', { body: { ...(body as Record<string, unknown>), source: 'desktop' } })).status).toBe(409);
    expect((await call('POST', '/api/recordings/native', { body: nativeBody({ source: 'bot' }) })).status).toBe(400);
    expect((await call('POST', '/api/recordings/native', { token: null, body })).status).toBe(401);
    const id = created.json.data.recording.id;

    expect((await call('POST', `/api/recordings/${id}/upload/init`, { body: {} })).status).toBe(409); // consent required
    const consent = request('recordConsent', consentBody());
    expect((await call('POST', `/api/recordings/${id}/consent`, { body: consent })).status).toBe(201);
    expect((await call('POST', `/api/recordings/${id}/consent`, { body: consent })).status).toBe(200);
    expect((await call('POST', `/api/recordings/${id}/consent`, { body: { ...(consent as Record<string, unknown>), method: 'meeting_chat' } })).status).toBe(400);
    expect((await call('POST', '/api/recordings/r1/consent', { body: consent })).status).toBe(409);
    expect((await call('POST', '/api/recordings/nope/consent', { body: consent })).status).toBe(404);

    expect((await call('POST', `/api/recordings/${id}/upload/init`, { body: request('uploadInit', { totalBytes: 4000 }) })).status).toBe(200);
    expect((await call('POST', `/api/recordings/${id}/upload/parts`, { body: { partNumbers: [0] } })).status).toBe(400); // invalid per the spec too (asserted below)
    const parts = await call('POST', `/api/recordings/${id}/upload/parts`, { body: request('uploadParts', { partNumbers: [1, 2] }) });
    expect(parts.status).toBe(200);
    const p1 = await putPart(parts.json.data.urls['1'].url, m4a(2000));
    const p2 = await putPart(parts.json.data.urls['2'].url, Buffer.alloc(300));
    expect((await call('GET', `/api/recordings/${id}/upload/status`)).json.data.parts).toHaveLength(2);
    const complete = request('uploadComplete', { parts: [{ partNumber: 1, etag: p1.etag }, { partNumber: 2, etag: p2.etag }], durationMs: 61_000 });
    expect((await call('POST', `/api/recordings/${id}/upload/complete`, { body: { ...(complete as Record<string, unknown>), parts: [{ partNumber: 1, etag: '"wrong"' }] } })).status).toBe(409);
    expect((await call('POST', `/api/recordings/${id}/upload/complete`, { body: complete })).status).toBe(200);
    expect((await call('POST', `/api/recordings/${id}/upload/complete`, { body: complete })).status).toBe(200);
    expect((await call('POST', `/api/recordings/${id}/upload/abort`)).status).toBe(409);
    expect((await call('POST', '/api/recordings/nope/upload/init', { body: {} })).status).toBe(404);

    const other = await createNative(mock);
    expect((await call('POST', `/api/recordings/${other}/upload/abort`)).status).toBe(200);
    expect((await call('GET', `/api/recordings/${other}/upload/status`)).status).toBe(200);
  });

  it('speakers and mapping', async () => {
    expect((await call('GET', '/api/recordings/r1/speakers')).status).toBe(200);
    expect((await call('GET', '/api/recordings/r2/speakers')).status).toBe(409);
    expect((await call('GET', '/api/recordings/nope/speakers')).status).toBe(404);
    const url = (s: string) => `/api/recordings/r1/speakers/${s}/mapping`;
    expect((await call('PUT', url(IDS.sp1), { body: request('mapSpeaker', { participantId: IDS.pa1 }) })).status).toBe(200);
    expect((await call('PUT', url(IDS.sp2), { body: { participantId: IDS.pa1 } })).status).toBe(409);
    expect((await call('PUT', url(IDS.sp2), { body: request('mapSpeaker', { newParticipant: { name: 'Dana', email: null } }) })).status).toBe(200);
    expect((await call('PUT', url(IDS.sp2), { body: request('mapSpeaker', { clear: true }) })).status).toBe(200);
    expect((await call('PUT', url(IDS.sp3), { body: { participantId: IDS.pa3, clear: true } })).status).toBe(400);
    expect((await call('PUT', url('00000000-0000-4000-8000-00000000dead'), { body: { clear: true } })).status).toBe(404);
  });

  it('notes', async () => {
    const empty = await call('GET', '/api/recordings/r3/notes');
    expect(empty.json.data.etag).toBeNull();
    const first = await call('PUT', '/api/recordings/r3/notes', { body: { markdown: 'a' }, headers: { 'If-None-Match': '*' } });
    expect(first.status).toBe(200);
    expect((await call('GET', '/api/recordings/r3/notes')).headers.get('etag')).toBe(first.json.data.etag);
    expect((await call('PUT', '/api/recordings/r3/notes', { body: { markdown: 'b' }, headers: { 'If-None-Match': '*' } })).status).toBe(412);
    expect((await call('PUT', '/api/recordings/r3/notes', { body: { markdown: 'b' }, headers: {} })).status).toBe(428);
    expect((await call('PUT', '/api/recordings/r3/notes', { body: { nope: 1 }, headers: { 'If-Match': first.json.data.etag } })).status).toBe(400);
    expect((await call('PUT', '/api/recordings/r3/notes', { body: { markdown: 'x'.repeat(256 * 1024 + 1) }, headers: { 'If-Match': first.json.data.etag } })).status).toBe(413);
    expect((await call('GET', '/api/recordings/nope/notes')).status).toBe(404);
  });

  it('documents', async () => {
    const ok = await call('POST', '/api/recordings/r1/generate-document', { body: { agentId: IDS.agent1, additionalContext: 'be brief' } });
    expect(ok.status).toBe(200);
    expect((await call('POST', '/api/recordings/r1/generate-document', { body: { agentId: IDS.pa1 } })).status).toBe(404);
    expect((await call('POST', '/api/recordings/r2/generate-document', { body: { agentId: IDS.agent1 } })).status).toBe(409);
    expect((await call('POST', '/api/recordings/r1/generate-document', { body: { agentId: 'x' } })).status).toBe(400);
    expect((await call('GET', '/api/recordings/r1/suggested-agent')).status).toBe(200);
    expect((await call('GET', '/api/recordings/r2/suggested-agent')).status).toBe(409);
    const q = await boot({ quotaExhausted: true });
    const res = await q.call('POST', '/api/recordings/r1/generate-document', { body: { agentId: IDS.agent1 } });
    q.close();
    expect(validateResponse('generateDocument', res.status, res.json).errors).toEqual([]);
    expect(res.status).toBe(402);
    const created = await boot({ quotaExhausted: true });
    const r402 = await created.call('POST', '/api/recordings/native', { body: nativeBody() });
    created.close();
    expect(validateResponse('createNativeRecording', r402.status, r402.json).errors).toEqual([]);
  });
});

describe('contract: spec coverage and request-schema parity', () => {
  it('every documented operation was exercised, except the one the mock deliberately does not implement', () => {
    const uncovered = operations.map((o) => o.operationId).filter((id) => !seen.has(id));
    expect(uncovered).toEqual(['deviceApprove']); // the mock approves inside `start`; a real server has an approval page + POST
  });
  it('every success response documented for an exercised operation was actually produced at least once', () => {
    const missing: string[] = [];
    for (const o of operations) {
      if (!seen.has(o.operationId)) continue;
      for (const status of Object.keys(o.op.responses).filter((s) => s.startsWith('2') || s === '302')) {
        if (!seen.get(o.operationId)!.has(Number(status))) missing.push(`${o.operationId} ${status}`);
      }
    }
    expect(missing).toEqual([]);
  });
  it('the request schemas reject what the mock rejects (a request the spec forbids must not look fine)', () => {
    const forbidden: Array<[string, unknown]> = [
      ['mapSpeaker', { participantId: IDS.pa1, clear: true }],
      ['mapSpeaker', {}],
      ['mapSpeaker', { clear: false }],
      ['mapSpeaker', { newParticipant: { name: '' } }],
      ['uploadParts', { partNumbers: [1, 1] }],
      ['uploadParts', { partNumbers: [] }],
      ['uploadParts', { partNumbers: [65] }],
      ['uploadComplete', { parts: [], durationMs: 5 }],
      ['uploadComplete', { parts: [{ partNumber: 1, etag: '"a"' }], durationMs: 0 }],
      ['recordConsent', consentBody({ method: 'meeting_chat' })],
      ['recordConsent', consentBody({ status: 'failed' })],
      ['createNativeRecording', nativeBody({ source: 'bot' })],
      ['createNativeRecording', nativeBody({ contentType: 'audio/ogg' })],
      ['createNativeRecording', { ...nativeBody(), surprise: true }],
      ['deviceToken', { grant_type: 'authorization_code', code: 'sdc_x', code_verifier: 'short' }],
    ];
    for (const [op, body] of forbidden) {
      expect(validateRequest(op, body).ok, `${op} ${JSON.stringify(body)} should be invalid per the spec`).toBe(false);
    }
  });
  it('the spec lists exactly the endpoints documented in the markdown specs (no silent additions)', () => {
    const ids = operations.map((o) => o.operationId).sort();
    expect(ids).toEqual(['createNativeRecording', 'deviceApprove', 'deviceRevokeCurrent', 'deviceStart', 'deviceToken', 'generateDocument', 'getNotes', 'listSpeakers', 'mapSpeaker', 'putNotes', 'recordConsent', 'suggestedAgent', 'uploadAbort', 'uploadComplete', 'uploadInit', 'uploadParts', 'uploadStatus'].sort());
    expect(Object.keys(spec.paths)).toHaveLength(16);
  });
});
