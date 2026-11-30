// @vitest-environment node
/**
 * The REAL REST adapters (src/actions/*) against the contract mock. Proves the replacements for the main repo's
 * server actions handle the backend's actual response shapes: the {data} envelope, the {error:{code,message}} envelope,
 * and the flat 402 quota body. Every request the adapters send is also validated against the OpenAPI.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { boot, IDS, MOCK_DEVICE_TOKEN, type Mock } from '../../mock-server/harness';
import { operations, validateRequest } from '../../mock-server/openapi';
import { setTokenProvider } from '@/lib/http';
import { generateDocument, getAgents, getGeneratedDocuments, suggestBestAgent } from '@/actions/agents';
import { retryAnalysis } from '@/actions/analysis';
import { errorCode, errorText, failureMessage, missingEndpoint, quotaFields } from '@/actions/rest';

let mock: Mock | undefined;
const sent: Array<{ method: string; path: string; body: unknown }> = [];
const realFetch = globalThis.fetch;

async function useMock(options: Parameters<typeof boot>[0] = {}) {
  mock = await boot(options);
  vi.stubEnv('VITE_API_BASE_URL', mock.base);
  setTokenProvider({ getToken: async () => MOCK_DEVICE_TOKEN });
}

beforeEach(() => {
  sent.length = 0;
  vi.stubGlobal('fetch', (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    sent.push({ method: init?.method ?? 'GET', path: url.pathname, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
    return realFetch(input, init);
  });
});
afterEach(() => {
  mock?.close();
  mock = undefined;
  setTokenProvider(null);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Every request body the adapters sent must be valid per the spec for the operation it targeted. */
function expectSentRequestsValid() {
  for (const req of sent) {
    const op = operations.find((o) => o.method === req.method && new RegExp('^' + o.path.replace(/\{[^}]+\}/g, '[^/]+') + '$').test(req.path));
    if (!op || req.body === undefined) continue;
    expect(validateRequest(op.operationId, req.body).errors, `${req.method} ${req.path}`).toEqual([]);
  }
}

describe('error-body helpers (the shapes production really returns)', () => {
  it('reads both the ApiError envelope and the legacy string error', () => {
    expect(errorText({ error: { code: 'E2001', message: 'Authentication required' } })).toBe('Authentication required');
    expect(errorText({ error: 'Unauthorized' })).toBe('Unauthorized');
    expect(errorText({ message: 'plain' })).toBe('plain');
    expect(errorText({})).toBeNull();
    expect(errorText(null)).toBeNull();
    expect(errorCode({ error: { code: 'E3601', message: 'x' } })).toBe('E3601');
    expect(errorCode({ error: 'x' })).toBeNull();
  });
  it('never renders an object as "[object Object]"', () => {
    const msg = failureMessage({ ok: false, status: 401, body: { error: { code: 'E2001', message: 'Authentication required' } } }, 'Failed');
    expect(msg).toBe('Authentication required');
    expect(msg).not.toContain('[object');
  });
  it('falls back to a message naming the HTTP status, or the transport error', () => {
    expect(failureMessage({ ok: false, status: 502, body: null }, 'Failed')).toBe('Failed (HTTP 502)');
    expect(failureMessage({ ok: false, status: 0, body: null, transportError: 'offline' }, 'Failed')).toBe('Failed (offline)');
  });
  it('reads the flat 402 body, including the upgrade URL nested under quota', () => {
    const body = { error: 'Monthly AI action limit reached', code: 'QUOTA_EXCEEDED', quota: { kind: 'aiAction', upgradeUrl: 'https://x.test/upgrade' } };
    expect(quotaFields({ ok: false, status: 402, body })).toEqual({ error: 'Monthly AI action limit reached', code: 'QUOTA_EXCEEDED', upgradeUrl: 'https://x.test/upgrade' });
    expect(quotaFields({ ok: false, status: 400, body })).toBeNull();
  });
  it('reports "not supported yet" for a bare 404/405/501, but not for a real ApiError 404 or a transport failure', () => {
    expect(missingEndpoint({ ok: false, status: 501, body: null }, 'POST /x')).toMatch(/needs POST \/x/);
    expect(missingEndpoint({ ok: false, status: 404, body: null }, 'POST /x')).toMatch(/does not support/);
    expect(missingEndpoint({ ok: false, status: 404, body: { error: { code: 'E3601', message: 'Agent not found' } } }, 'POST /x')).toBeNull();
    expect(missingEndpoint({ ok: false, status: 0, body: null, transportError: 'offline' }, 'POST /x')).toBeNull();
    expect(missingEndpoint({ ok: false, status: 500, body: null }, 'POST /x')).toBeNull();
  });
});

describe('generateDocument', () => {
  it('returns the finished document and wasTruncated from the { data } envelope', async () => {
    await useMock();
    const res = await generateDocument('r1', IDS.agent1, 'be brief');
    expect(res).toMatchObject({ success: true, wasTruncated: false, data: { agentId: IDS.agent1, title: 'Meeting minutes' } });
    expect(sent.at(-1)).toMatchObject({ method: 'POST', path: '/api/recordings/r1/generate-document', body: { agentId: IDS.agent1, additionalContext: 'be brief' } });
    expectSentRequestsValid();
  });
  it('omits additionalContext when none was given (the spec forbids null/empty extras)', async () => {
    await useMock();
    await generateDocument('r1', IDS.agent1);
    expect(sent.at(-1)?.body).toEqual({ agentId: IDS.agent1 });
    expectSentRequestsValid();
  });
  it('maps the flat 402 to QUOTA_EXCEEDED with the upgrade URL, without calling it a server error', async () => {
    await useMock({ quotaExhausted: true });
    const res = await generateDocument('r1', IDS.agent1);
    expect(res).toMatchObject({ success: false, code: 'QUOTA_EXCEEDED', upgradeUrl: 'https://notetaker.example.test/upgrade' });
    expect((res as { error: string }).error).toContain('AI action limit');
  });
  it('shows the server message of an ApiError envelope (agent not found), not "not supported" and not "[object Object]"', async () => {
    await useMock();
    const res = await generateDocument('r1', '00000000-0000-4000-8000-00000000dead');
    expect(res).toEqual({ success: false, error: 'Agent not found' });
  });
  it('explains a recording that has no analysis yet', async () => {
    await useMock();
    expect(await generateDocument('r2', IDS.agent1)).toEqual({ success: false, error: 'No completed analysis for this recording' });
  });
  it('reports a transport failure loudly, never as success', async () => {
    await useMock();
    mock!.close();
    const res = await generateDocument('r1', IDS.agent1);
    expect(res.success).toBe(false);
    expect((res as { error: string }).error).toMatch(/Failed to generate document/);
  });
  it('says the endpoint is missing when the backend answers a bare 501', async () => {
    await useMock();
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: { code: 'E5001', message: 'Not mocked' } }), { status: 501 }));
    const res = await generateDocument('r1', IDS.agent1);
    expect(res).toMatchObject({ success: false });
    expect((res as { error: string }).error).toMatch(/needs POST \/api\/recordings\/:id\/generate-document/);
  });
});

describe('suggestBestAgent', () => {
  it('returns the cached suggestion', async () => {
    await useMock();
    expect(await suggestBestAgent('r1')).toEqual({ success: true, agentId: IDS.agent1 });
  });
  it('relays why there is none (E3123) and does not treat a real 404 as "unsupported"', async () => {
    await useMock();
    expect(await suggestBestAgent('r2')).toEqual({ success: false, error: 'No completed analysis for this recording' });
    expect(await suggestBestAgent('nope')).toEqual({ success: false, error: 'Recording not found' });
  });
});

describe('endpoints that already exist (legacy shapes)', () => {
  it('getAgents returns the array', async () => {
    await useMock();
    const res = await getAgents();
    expect(res.success).toBe(true);
    expect((res as { data: unknown[] }).data).toHaveLength(2);
  });
  it('getAgents reports an auth failure with the real envelope message', async () => {
    await useMock();
    setTokenProvider({ getToken: async () => 'not-a-token' });
    expect(await getAgents()).toEqual({ success: false, error: 'Authentication required' });
  });
  it('getGeneratedDocuments returns the { success, data } list', async () => {
    await useMock();
    expect(await getGeneratedDocuments('r1')).toEqual({ success: true, data: [] });
  });
  it('retryAnalysis returns the new analysis id', async () => {
    await useMock();
    expect(await retryAnalysis('r1')).toEqual({ success: true, analysisId: 'an2' });
  });
});
