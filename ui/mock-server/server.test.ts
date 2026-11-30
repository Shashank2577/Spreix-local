import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, consentBody, createNative, IDS, MOCK_DEVICE_TOKEN, type Mock } from './harness';

let mock: Mock;
beforeAll(async () => { mock = await boot(); });
afterAll(() => mock.close());
const c = (method: string, path: string, init?: Parameters<Mock['call']>[2]) => mock.call(method, path, init);

describe('auth envelope (matches production byte for byte)', () => {
  it('answers a protected route with no token with the real E2001 body', async () => {
    const res = await c('GET', '/api/recordings', { token: null });
    expect(res.status).toBe(401);
    expect(res.json).toEqual({ error: { code: 'E2001', message: 'Authentication required' } });
  });
  it('rejects a wrong token the same way', async () => {
    const res = await c('GET', '/api/recordings', { token: 'nope' });
    expect(res.status).toBe(401);
    expect(res.json.error.code).toBe('E2001');
  });
  it('answers {session:null} to the public session probe when signed out', async () => {
    const res = await c('GET', '/api/auth/session', { token: null });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ session: null });
  });
  it('answers 501 with an error envelope, not an empty 200, for an unmocked path', async () => {
    const res = await c('GET', '/api/threads');
    expect(res.status).toBe(501);
    expect(res.json.error).toMatchObject({ code: 'E5001', message: 'Not mocked' });
  });
  it('sends explicit CORS headers for a native shell origin', async () => {
    const res = await fetch(`${mock.base}/api/recordings`, { method: 'OPTIONS', headers: { Origin: 'capacitor://localhost' } });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-headers')).toContain('Authorization');
    expect(res.headers.get('access-control-allow-headers')).toContain('If-Match');
    expect(res.headers.get('access-control-allow-origin')).toBe('capacitor://localhost');
  });
});

describe('existing endpoints keep their legacy shapes', () => {
  it('lists recordings as { data, meta }', async () => {
    const body = (await c('GET', '/api/recordings?pageSize=5')).json;
    expect(body.data.length).toBeGreaterThan(0);
    expect(body.meta).toMatchObject({ page: 1, hasMore: false });
  });
  it('serves a recording with analysis, transcript, speakers and participants (bare object, as today)', async () => {
    const r = (await c('GET', '/api/recordings/r1')).json;
    expect(r.analyses[0].transcript.segments.length).toBeGreaterThan(0);
    expect(r.analyses[0].speakers).toHaveLength(3);
    expect(r.participantRecords.length).toBeGreaterThan(0);
  });
  it('404s an unknown recording', async () => {
    expect((await c('GET', '/api/recordings/nope')).status).toBe(404);
  });
});

describe('speaker mapping (docs/handoff/backend/04-speakers.md)', () => {
  const map = (speakerId: string, body: unknown) => c('PUT', `/api/recordings/r1/speakers/${speakerId}/mapping`, { body });
  const list = async () => (await c('GET', '/api/recordings/r1/speakers')).json.data;

  it('lists speakers with talk time, samples and mapping, plus candidate participants', async () => {
    const data = await list();
    expect(data.speakers).toHaveLength(3);
    expect(data.speakers[0]).toMatchObject({ id: IDS.sp1, mappedParticipantId: null });
    expect(data.speakers[0].talkTimeSeconds).toBeGreaterThan(0);
    expect(data.participants.map((p: { name: string }) => p.name)).toContain('Meera Shah');
  });
  it('maps a speaker to an existing participant and sets its display name', async () => {
    const res = await map(IDS.sp1, { participantId: IDS.pa1 });
    expect(res.status).toBe(200);
    expect(res.json.data.speaker).toMatchObject({ id: IDS.sp1, userRenamedTo: 'Priya Nair', mappedParticipantId: IDS.pa1 });
    expect(res.json.data.participants.find((p: { id: string }) => p.id === IDS.pa1).speakerId).toBe(IDS.sp1);
  });
  it('NEVER changes trust fields of an existing participant (privacy invariant, 04 §2)', async () => {
    const before = (await list()).participants.find((p: { id: string }) => p.id === IDS.pa3);
    expect(before).toMatchObject({ source: 'platform', verified: false, email: null });
    const after = (await map(IDS.sp3, { participantId: IDS.pa3 })).json.data.participants.find((p: { id: string }) => p.id === IDS.pa3);
    expect({ source: after.source, verified: after.verified, email: after.email }).toEqual({ source: 'platform', verified: false, email: null });
    expect(after.speakerId).toBe(IDS.sp3);
  });
  it('allows a person with no email (one speaker, one person, email optional)', async () => {
    expect((await list()).speakers.find((s: { id: string }) => s.id === IDS.sp3).userRenamedTo).toBe('Meera Shah');
  });
  it('409s when the participant is already mapped to a different speaker, naming that speaker', async () => {
    const res = await map(IDS.sp2, { participantId: IDS.pa1 });
    expect(res.status).toBe(409);
    expect(res.json.error).toMatchObject({ code: 'E3122', context: { speakerId: IDS.sp1 } });
  });
  it('remapping a speaker replaces its old link', async () => {
    await map(IDS.sp1, { participantId: IDS.pa2 });
    const { participants } = await list();
    expect(participants.find((p: { id: string }) => p.id === IDS.pa1).speakerId).toBeNull();
    expect(participants.find((p: { id: string }) => p.id === IDS.pa2).speakerId).toBe(IDS.sp1);
  });
  it('creates a new participant (manual, verified, typed email lower-cased) or one without an email', async () => {
    const res = await map(IDS.sp2, { newParticipant: { name: '  Dana Whitfield ', email: 'Dana@Example.test' } });
    expect(res.json.data.speaker.userRenamedTo).toBe('Dana Whitfield');
    expect(res.json.data.participants.find((p: { name: string }) => p.name === 'Dana Whitfield')).toMatchObject({ email: 'dana@example.test', source: 'manual', verified: true });
    const noEmail = await map(IDS.sp2, { newParticipant: { name: 'Sam' } });
    expect(noEmail.json.data.participants.find((p: { name: string }) => p.name === 'Sam').email).toBeNull();
  });
  it('rejects a bad email, a blank name, ambiguous bodies and unknown keys with the error envelope', async () => {
    for (const body of [{ newParticipant: { name: 'X', email: 'not-an-email' } }, { newParticipant: { name: '  ' } }, { participantId: IDS.pa1, clear: true }, {}, { clear: true, extra: 1 }, { clear: false }]) {
      const res = await map(IDS.sp3, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.json.error.code).toMatch(/^E1/);
    }
  });
  it('clears a mapping', async () => {
    const res = await map(IDS.sp2, { clear: true });
    expect(res.json.data.speaker).toMatchObject({ userRenamedTo: null, mappedParticipantId: null });
  });
  it('404s an unknown speaker (E3120), participant (E3121) and recording (E3101)', async () => {
    expect((await map('00000000-0000-4000-8000-00000000dead', { clear: true })).json.error.code).toBe('E3120');
    expect((await map(IDS.sp1, { participantId: '00000000-0000-4000-8000-00000000dead' })).json.error.code).toBe('E3121');
    expect((await c('GET', '/api/recordings/nope/speakers')).json.error.code).toBe('E3101');
  });
  it('409s E3123 for a recording with no completed analysis', async () => {
    const res = await c('GET', '/api/recordings/r2/speakers');
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe('E3123');
  });
  it('shows the mapped name in talk-time (display precedence: userRenamedTo first)', async () => {
    const t = (await c('GET', '/api/recordings/r1/talk-time')).json;
    expect(t.speakers.map((s: { displayName: string }) => s.displayName)).toContain('Meera Shah');
  });
});

describe('consent record (docs/handoff/backend/03-consent.md)', () => {
  it('accepts an in-app notice on a native recording, 201 then idempotent 200', async () => {
    const id = await createNative(mock);
    const first = await c('POST', `/api/recordings/${id}/consent`, { body: consentBody() });
    expect(first.status).toBe(201);
    const again = await c('POST', `/api/recordings/${id}/consent`, { body: consentBody() });
    expect(again.status).toBe(200);
    expect(again.json.data.id).toBe(first.json.data.id);
  });
  it('refuses consent evidence on a bot recording (evidence integrity)', async () => {
    const res = await c('POST', '/api/recordings/r1/consent', { body: consentBody() });
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe('E3003');
  });
  it('rejects the bot-only method, a non-posted status, a missing message/version and a spoofed clock', async () => {
    const id = await createNative(mock);
    for (const over of [{ method: 'meeting_chat' }, { status: 'failed' }, { message: '' }, { noticeVersion: 'bad version!' }, { noticedAt: '2001-01-01T00:00:00Z' }, { noticedAt: 'x' }]) {
      const res = await c('POST', `/api/recordings/${id}/consent`, { body: consentBody(over) });
      expect(res.status, JSON.stringify(over)).toBe(400);
    }
  });
  it('shows up in the recording detail as consentNotices', async () => {
    const id = await createNative(mock);
    await c('POST', `/api/recordings/${id}/consent`, { body: consentBody({ message: 'Everyone was told, “quote” & unicode ✓' }) });
    const r = (await c('GET', `/api/recordings/${id}`)).json;
    expect(r.consentNotices[0]).toMatchObject({ method: 'in_app_notice', status: 'posted', message: 'Everyone was told, “quote” & unicode ✓' });
  });
  it('404s an unknown recording', async () => {
    expect((await c('POST', '/api/recordings/nope/consent', { body: consentBody() })).status).toBe(404);
  });
});

describe('notes sync (docs/handoff/backend/05-notes.md)', () => {
  const put = (id: string, markdown: unknown, headers: Record<string, string>) => c('PUT', `/api/recordings/${id}/notes`, { body: { markdown }, headers });
  it('returns an explicit empty note before any write', async () => {
    expect((await c('GET', '/api/recordings/r1/notes')).json).toEqual({ data: { markdown: '', etag: null, updatedAt: null } });
  });
  it('creates with If-None-Match: *, updates with the right ETag, and 412s a stale one with the current note in context', async () => {
    const first = await put('r2', 'one', { 'If-None-Match': '*' });
    expect(first.status).toBe(200);
    const etag1 = first.json.data.etag;
    expect((await put('r2', 'again', { 'If-None-Match': '*' })).status).toBe(412);
    expect((await put('r2', 'two', { 'If-Match': etag1 })).status).toBe(200);
    const stale = await put('r2', 'three', { 'If-Match': etag1 });
    expect(stale.status).toBe(412);
    expect(stale.json.error).toMatchObject({ code: 'E3130', context: { current: { markdown: 'two' } } });
    expect((await c('GET', '/api/recordings/r2/notes')).json.data.markdown).toBe('two');
  });
  it('requires exactly one precondition header (428)', async () => {
    expect((await put('r1', 'x', {})).status).toBe(428);
    expect((await put('r1', 'x', { 'If-Match': '"a"', 'If-None-Match': '*' })).json.error.code).toBe('E3132');
  });
  it('enforces the 256 KB cap in bytes, not characters', async () => {
    const atLimit = await put('r3', 'a'.repeat(256 * 1024), { 'If-None-Match': '*' });
    expect(atLimit.status).toBe(200);
    const tooBig = await put('r3', '€'.repeat(90_000), { 'If-Match': atLimit.json.data.etag }); // 270,000 bytes
    expect(tooBig.status).toBe(413);
    expect(tooBig.json.error.code).toBe('E3131');
  });
  it('404s notes of an unknown recording', async () => {
    expect((await c('GET', '/api/recordings/nope/notes')).status).toBe(404);
  });
});

describe('document generation (docs/handoff/backend/06-document-generation.md)', () => {
  it('generates synchronously and returns { document, wasTruncated }', async () => {
    const res = await c('POST', '/api/recordings/r1/generate-document', { body: { agentId: IDS.agent1 } });
    expect(res.status).toBe(200);
    expect(res.json.data.document).toMatchObject({ agentId: IDS.agent1, title: 'Meeting minutes' });
    expect(res.json.data.wasTruncated).toBe(false);
  });
  it('404s an unknown agent, 400s a bad id, 409s a recording without analysis', async () => {
    expect((await c('POST', '/api/recordings/r1/generate-document', { body: { agentId: '00000000-0000-4000-8000-00000000dead' } })).json.error.code).toBe('E3601');
    expect((await c('POST', '/api/recordings/r1/generate-document', { body: { agentId: 'x' } })).json.error.code).toBe('E1003');
    expect((await c('POST', '/api/recordings/r2/generate-document', { body: { agentId: IDS.agent1 } })).json.error.code).toBe('E3123');
  });
  it('suggests an agent for an analysed recording', async () => {
    expect((await c('GET', '/api/recordings/r1/suggested-agent')).json).toEqual({ data: { agentId: IDS.agent1 } });
    expect((await c('GET', '/api/recordings/r2/suggested-agent')).status).toBe(409);
  });
  it('answers the FLAT legacy 402 quota body when quota is exhausted', async () => {
    const q = await boot({ quotaExhausted: true });
    const res = await q.call('POST', '/api/recordings/r1/generate-document', { body: { agentId: IDS.agent1 } });
    q.close();
    expect(res.status).toBe(402);
    expect(res.json).toMatchObject({ error: expect.any(String), code: 'QUOTA_EXCEEDED', quota: { kind: 'aiAction', upgradeUrl: expect.any(String) } });
  });
});

describe('dev shortcut token', () => {
  it('is accepted on protected routes', async () => {
    expect((await c('GET', '/api/recordings', { token: MOCK_DEVICE_TOKEN })).status).toBe(200);
  });
});
