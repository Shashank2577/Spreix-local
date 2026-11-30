import type { AddressInfo } from 'node:net';
// @ts-expect-error plain .mjs without types
import { createMockServer, MOCK_DEVICE_TOKEN, IDS } from './server.mjs';

export { MOCK_DEVICE_TOKEN, IDS };

export interface MockOptions {
  accessTtlSeconds?: number;
  now?: () => number;
  quotaExhausted?: boolean;
  partSizeBytes?: number;
  minPartBytes?: number;
  maxBytes?: number;
}

export interface CallInit {
  body?: unknown;
  headers?: Record<string, string>;
  /** undefined = the dev shortcut token; null = no Authorization header; string = that bearer token. */
  token?: string | null;
}

export interface MockResponse {
  status: number;
  headers: Headers;
  json: any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** Starts a fresh mock (fresh state) on a free port. */
export async function boot(options: MockOptions = {}) {
  const server = createMockServer(options);
  await new Promise<void>((r) => server.listen(0, r));
  const base = `http://localhost:${(server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string, init: CallInit = {}): Promise<MockResponse> => {
    const token = init.token === undefined ? MOCK_DEVICE_TOKEN : init.token;
    const res = await fetch(base + path, {
      method,
      redirect: 'manual',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    const text = await res.text();
    let json: unknown;
    try { json = text ? JSON.parse(text) : undefined; } catch { json = text; }
    return { status: res.status, headers: res.headers, json };
  };
  return { server, base, call, close: () => server.close() };
}
export type Mock = Awaited<ReturnType<typeof boot>>;

/** The first bytes of a real m4a: size, then `ftyp`. Enough for the mock's content sniff. */
export const m4a = (payloadBytes: number) => Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypM4A '), Buffer.alloc(payloadBytes, 7)]);

export const nativeBody = (over: Record<string, unknown> = {}) => ({
  clientRecordingId: crypto.randomUUID(),
  source: 'mobile',
  title: 'Hallway chat',
  startedAt: new Date().toISOString(),
  contentType: 'audio/mp4',
  ...over,
});

export const consentBody = (over: Record<string, unknown> = {}) => ({
  method: 'in_app_notice', status: 'posted', message: 'This conversation is being recorded.', noticeVersion: 'v0',
  noticedAt: new Date().toISOString(), ...over,
});

/** Create a native recording and return its id. */
export async function createNative(mock: Mock, over: Record<string, unknown> = {}): Promise<string> {
  const res = await mock.call('POST', '/api/recordings/native', { body: nativeBody(over) });
  if (res.status !== 201) throw new Error(`native create failed: ${res.status} ${JSON.stringify(res.json)}`);
  return res.json.data.recording.id;
}

/** PUT bytes to a presigned URL the way a client would; returns the part's ETag header. */
export async function putPart(url: string, bytes: Buffer): Promise<{ status: number; etag: string | null }> {
  const res = await fetch(url, { method: 'PUT', body: new Uint8Array(bytes) });
  return { status: res.status, etag: res.headers.get('etag') };
}
