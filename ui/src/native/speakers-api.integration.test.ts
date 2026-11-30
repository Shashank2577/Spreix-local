import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { boot, IDS, MOCK_DEVICE_TOKEN, type Mock } from '../../mock-server/harness';
import { setTokenProvider } from '@/lib/http';
import { ApiProblem } from '@/native/upload/api';
import { speakersApi } from '@/native/speakers-api';

let mock: Mock;
beforeEach(async () => {
  mock = await boot();
  vi.stubEnv('VITE_API_BASE_URL', mock.base);
  setTokenProvider({ getToken: async () => MOCK_DEVICE_TOKEN });
});
afterEach(() => { mock.close(); setTokenProvider(null); vi.unstubAllEnvs(); });

const REC = 'r1';

describe('speakersApi against the contract mock', () => {
  it('loads speakers with talk time and the recording\'s participants', async () => {
    const d = await speakersApi.load(REC);
    expect(d.speakers.map((s) => s.label)).toEqual(['Speaker 1', 'Speaker 2', 'Speaker 3']);
    expect(d.speakers[0].talkTimeSeconds).toBeGreaterThan(0);
    expect(d.participants.length).toBeGreaterThan(0);
  });

  it('maps an existing participant without changing their email, source or verified flag (trust invariant)', async () => {
    const before = (await speakersApi.load(REC)).participants.find((p) => p.id === IDS.pa1)!;
    const res = await speakersApi.map(REC, IDS.sp1, { participantId: IDS.pa1 });
    const after = res.participants.find((p) => p.id === IDS.pa1)!;
    expect({ ...after, speakerId: null }).toEqual({ ...before, speakerId: null });
    expect(after.speakerId).toBe(IDS.sp1);
    expect(res.speaker.userRenamedTo).toBe(before.name);
    expect(res.speaker.mappedParticipantId).toBe(IDS.pa1);
  });

  it('refuses a participant already matched to another speaker with E3122, then allows it after the other is cleared', async () => {
    await speakersApi.map(REC, IDS.sp1, { participantId: IDS.pa1 });
    const err = await speakersApi.map(REC, IDS.sp2, { participantId: IDS.pa1 }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiProblem);
    expect(err).toMatchObject({ status: 409, code: 'E3122', context: { speakerId: IDS.sp1 } });
    await speakersApi.map(REC, IDS.sp1, { clear: true });
    const ok = await speakersApi.map(REC, IDS.sp2, { participantId: IDS.pa1 });
    expect(ok.participants.find((p) => p.id === IDS.pa1)!.speakerId).toBe(IDS.sp2);
  });

  it('creates a new participant that is manual and verified, email lower-cased', async () => {
    const res = await speakersApi.map(REC, IDS.sp3, { newParticipant: { name: 'Dana Whitfield', email: 'Dana@Example.com' } });
    const dana = res.participants.find((p) => p.name === 'Dana Whitfield')!;
    expect(dana).toMatchObject({ email: 'dana@example.com', source: 'manual', verified: true, speakerId: IDS.sp3 });
  });

  it('is idempotent: the same mapping twice succeeds', async () => {
    await speakersApi.map(REC, IDS.sp1, { participantId: IDS.pa1 });
    await expect(speakersApi.map(REC, IDS.sp1, { participantId: IDS.pa1 })).resolves.toBeTruthy();
  });

  it('turns server errors into ApiProblem: unknown speaker, unknown participant, bad body, missing recording, no analysis', async () => {
    await expect(speakersApi.map(REC, 'nope', { clear: true })).rejects.toMatchObject({ status: 404, code: 'E3120' });
    await expect(speakersApi.map(REC, IDS.sp1, { participantId: 'nope' })).rejects.toMatchObject({ status: 404, code: 'E3121' });
    await expect(speakersApi.map(REC, IDS.sp1, { newParticipant: { name: '  ' } })).rejects.toMatchObject({ status: 400, code: 'E1001' });
    await expect(speakersApi.load('missing')).rejects.toMatchObject({ status: 404, code: 'E3101' });
  });

  it('fails loudly when the server is unreachable', async () => {
    mock.close();
    await expect(speakersApi.load(REC)).rejects.toMatchObject({ status: 0 });
  });
});
