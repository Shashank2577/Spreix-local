import { hashOf, signRequest, type S3Credentials, encodeRfc3986 } from './sigv4'

/**
 * A bucket on an S3-compatible service. endpoint: empty for AWS (https://s3.<region>.amazonaws.com), or the service's
 * address (R2: https://<account>.r2.cloudflarestorage.com, MinIO: http://localhost:9000). Path-style addressing
 * (endpoint/bucket/key) works with every one of them, so it is the only one used.
 */
export type S3Target = { endpoint?: string; region: string; bucket: string; prefix?: string; credentials: S3Credentials }

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: Buffer | Uint8Array; signal?: AbortSignal }) =>
  Promise<{ ok: boolean; status: number; text(): Promise<string>; headers: { get(name: string): string | null } }>

export class S3Error extends Error {
  constructor(public status: number, public code: string, message: string) { super(message) }
}

/** <Code>…</Code> and <Message>…</Message> of an S3 error body */
export function parseS3Error(status: number, body: string): S3Error {
  const tag = (name: string) => new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(body)?.[1]?.trim()
  const code = tag('Code') ?? `HTTP${status}`
  return new S3Error(status, code, tag('Message') ?? `The storage service answered ${status}`)
}

export function baseUrl(t: S3Target): string {
  const raw = t.endpoint?.trim() || `https://s3.${t.region}.amazonaws.com`
  return raw.replace(/\/+$/, '')
}

/** endpoint/bucket/prefix/key, each segment escaped */
export function objectUrl(t: S3Target, key: string): URL {
  const full = [t.prefix?.replace(/^\/+|\/+$/g, ''), key].filter(Boolean).join('/')
  return new URL(`${baseUrl(t)}/${encodeRfc3986(t.bucket)}/${full.split('/').map((s) => encodeRfc3986(s)).join('/')}`)
}

export function createS3(t: S3Target, f: FetchLike = fetch as unknown as FetchLike) {
  const send = async (method: string, url: URL, body?: Buffer, headers: Record<string, string> = {}, signal?: AbortSignal) => {
    const payloadHash = hashOf(body ?? '')
    const signed = signRequest({ method, url, region: t.region, payloadHash, credentials: t.credentials, headers })
    // fetch sets Host itself
    const { host: _host, ...sent } = signed
    const r = await f(url.toString(), { method, headers: sent, ...(body ? { body } : {}), signal })
    if (!r.ok) throw parseS3Error(r.status, await r.text().catch(() => ''))
    return r
  }
  return {
    async put(key: string, body: Buffer, contentType: string, signal?: AbortSignal): Promise<string | null> {
      const r = await send('PUT', objectUrl(t, key), body, { 'content-type': contentType, 'content-length': String(body.length) }, signal)
      return r.headers.get('etag')
    },
    async head(key: string, signal?: AbortSignal): Promise<boolean> {
      try { await send('HEAD', objectUrl(t, key), undefined, {}, signal); return true } catch (e) {
        if (e instanceof S3Error && e.status === 404) return false
        throw e
      }
    },
    /** a small object that proves the keys can write to this bucket and prefix, then is removed */
    async check(signal?: AbortSignal): Promise<void> {
      const key = `.spreix-check-${Date.now()}`
      await send('PUT', objectUrl(t, key), Buffer.from('ok'), { 'content-type': 'text/plain', 'content-length': '2' }, signal)
      await send('DELETE', objectUrl(t, key), undefined, {}, signal).catch(() => {})
    },
  }
}
