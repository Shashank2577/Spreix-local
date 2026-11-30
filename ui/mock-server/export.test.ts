import { afterEach, describe, expect, it } from 'vitest';
import { boot, type Mock } from './harness';

let mock: Mock | undefined;
afterEach(() => mock?.close());

describe('mock export download', () => {
  it('serves a file with a Content-Disposition filename for an owned recording', async () => {
    mock = await boot();
    const r = await mock.call('GET', '/api/export/r1?format=transcript-txt');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-disposition')).toBe('attachment; filename="transcript.txt"');
    expect(String(r.json)).toContain('Thanks everyone');
  });
  it('needs the bearer token, 404s a missing recording, 400s an unknown format', async () => {
    mock = await boot();
    expect((await mock.call('GET', '/api/export/r1?format=pack', { token: null })).status).toBe(401);
    expect((await mock.call('GET', '/api/export/nope?format=pack')).status).toBe(404);
    expect((await mock.call('GET', '/api/export/r1?format=wat')).status).toBe(400);
  });
});
