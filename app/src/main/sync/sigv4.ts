import { createHash, createHmac } from 'node:crypto'

/**
 * AWS Signature Version 4 for S3 and anything that speaks its API (AWS, Cloudflare R2, MinIO, Backblaze B2, Wasabi).
 * Only what an upload needs: one request, its headers signed, the body's SHA-256 sent as x-amz-content-sha256.
 */

export type S3Credentials = { accessKeyId: string; secretAccessKey: string; sessionToken?: string }

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')
const hmac = (key: string | Buffer, data: string) => createHmac('sha256', key).update(data).digest()

/** RFC 3986, as S3 wants it: everything but unreserved characters escaped; '/' kept in paths */
export function encodeRfc3986(s: string, keepSlash = false): string {
  const out = encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
  return keepSlash ? out.replace(/%2F/g, '/') : out
}

/** 20261129T224500Z and 20261129 */
export function amzDates(at: Date): { amzDate: string; day: string } {
  const amzDate = at.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  return { amzDate, day: amzDate.slice(0, 8) }
}

export type SignInput = {
  method: string
  url: URL
  region: string
  service?: string
  headers?: Record<string, string>
  /** the body's SHA-256 in hex; UNSIGNED-PAYLOAD is also accepted by S3 */
  payloadHash: string
  credentials: S3Credentials
  at?: Date
}

/** The headers to send: the caller's, plus host, x-amz-date, x-amz-content-sha256, the session token and Authorization */
export function signRequest(i: SignInput): Record<string, string> {
  const service = i.service ?? 's3'
  const { amzDate, day } = amzDates(i.at ?? new Date())
  const headers: Record<string, string> = {}
  for (const [k, v] of Object.entries(i.headers ?? {})) headers[k.toLowerCase()] = String(v).trim().replace(/\s+/g, ' ')
  headers.host = i.url.host
  headers['x-amz-date'] = amzDate
  headers['x-amz-content-sha256'] = i.payloadHash
  if (i.credentials.sessionToken) headers['x-amz-security-token'] = i.credentials.sessionToken
  const names = Object.keys(headers).sort()
  const canonicalHeaders = names.map((n) => `${n}:${headers[n]}\n`).join('')
  const signedHeaders = names.join(';')
  const query = [...i.url.searchParams.entries()]
    .map(([k, v]) => [encodeRfc3986(k), encodeRfc3986(v)] as const)
    .sort(([a, x], [b, y]) => (a < b ? -1 : a > b ? 1 : x < y ? -1 : x > y ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`).join('&')
  // the path as sent: each segment escaped once (S3 does not normalise or double-escape)
  const path = i.url.pathname.split('/').map((seg) => encodeRfc3986(decodeURIComponent(seg))).join('/') || '/'
  const canonical = [i.method.toUpperCase(), path, query, canonicalHeaders, signedHeaders, i.payloadHash].join('\n')
  const scope = `${day}/${i.region}/${service}/aws4_request`
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n')
  const key = hmac(hmac(hmac(hmac(`AWS4${i.credentials.secretAccessKey}`, day), i.region), service), 'aws4_request')
  const signature = createHmac('sha256', key).update(toSign).digest('hex')
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${i.credentials.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
  return headers
}

export const hashOf = sha256
