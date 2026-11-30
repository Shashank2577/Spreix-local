import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore, type Store } from '../src/main/store'
import { signRequest } from '../src/main/sync/sigv4'
import { createS3, objectUrl, parseS3Error, type FetchLike } from '../src/main/sync/s3'
import { createSync, meetingDocument } from '../src/main/sync/engine'
import { cleanForm, endpointAllowed } from '../src/main/sync/ipc'
import type { Meeting } from '../src/shared/types'

describe('Signature Version 4', () => {
  // AWS's own worked example: "GET Object" in the S3 API reference (Signature Version 4, header-based authentication)
  it('matches the S3 documentation example byte for byte', () => {
    const h = signRequest({
      method: 'GET', url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'), region: 'us-east-1',
      headers: { Range: 'bytes=0-9' }, payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      credentials: { accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' },
      at: new Date(Date.UTC(2013, 4, 24)),
    })
    expect(h.authorization).toBe('AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, '
      + 'SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41')
  })
  it('signs a session token when there is one', () => {
    const h = signRequest({ method: 'PUT', url: new URL('https://s3.example.com/b/k'), region: 'eu-west-1', payloadHash: 'UNSIGNED-PAYLOAD',
      credentials: { accessKeyId: 'A', secretAccessKey: 'S', sessionToken: 'T' } })
    expect(h['x-amz-security-token']).toBe('T')
    expect(h.authorization).toContain('x-amz-security-token')
  })
})

describe('S3 addresses and errors', () => {
  const t = { region: 'us-east-1', bucket: 'notes', credentials: { accessKeyId: 'a', secretAccessKey: 'b' } }
  it('uses AWS by default and the given endpoint otherwise, path style, each segment escaped', () => {
    expect(objectUrl(t, 'meetings/x/notes.md').toString()).toBe('https://s3.us-east-1.amazonaws.com/notes/meetings/x/notes.md')
    expect(objectUrl({ ...t, endpoint: 'http://localhost:9000/', prefix: '/team a/' }, 'a b.md').toString()).toBe('http://localhost:9000/notes/team%20a/a%20b.md')
  })
  it('reads the code and message of an S3 error', () => {
    const e = parseS3Error(403, '<Error><Code>SignatureDoesNotMatch</Code><Message>The signature does not match</Message></Error>')
    expect([e.status, e.code, e.message]).toEqual([403, 'SignatureDoesNotMatch', 'The signature does not match'])
  })
  it('PUTs with the signed headers and the body', async () => {
    const calls: Array<{ url: string; method: string; headers: Record<string, string>; body?: Uint8Array }> = []
    const f: FetchLike = async (url, init) => { calls.push({ url, ...init }); return { ok: true, status: 200, text: async () => '', headers: { get: () => '"etag"' } } }
    expect(await createS3(t, f).put('k.json', Buffer.from('{}'), 'application/json')).toBe('"etag"')
    expect(calls[0].method).toBe('PUT')
    expect(calls[0].headers.authorization).toMatch(/^AWS4-HMAC-SHA256 /)
    expect(calls[0].headers['x-amz-content-sha256']).toBe('44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a')
    expect(calls[0].headers.host).toBeUndefined()
  })
})

describe('the settings form', () => {
  it('keeps keys out of plain http to the internet, but allows this computer and the local network', () => {
    expect(endpointAllowed('')).toBe(true)
    expect(endpointAllowed('https://acct.r2.cloudflarestorage.com')).toBe(true)
    expect(endpointAllowed('http://localhost:9000')).toBe(true)
    expect(endpointAllowed('http://192.168.1.20:9000')).toBe(true)
    expect(endpointAllowed('http://nas.local:9000')).toBe(true)
    expect(endpointAllowed('http://example.com')).toBe(false)
  })
  it('refuses a malformed endpoint or region and fills the default region', () => {
    expect(cleanForm({ endpoint: 'ftp://x', bucket: 'b' })).toBeNull()
    expect(cleanForm({ region: 'us east', bucket: 'b' })).toBeNull()
    expect(cleanForm({ bucket: ' b ', prefix: '/p/' })).toMatchObject({ bucket: 'b', prefix: 'p', region: 'us-east-1', includeSlides: true, includeAudio: false })
  })
})

describe('the sync engine', () => {
  let store: Store
  let root: string
  let objects: Map<string, { body: Buffer; type: string }>
  let fail: number | null
  const fetchFake: FetchLike = async (url, init) => {
    if (fail) return { ok: false, status: fail, text: async () => '<Error><Code>AccessDenied</Code><Message>Access Denied</Message></Error>', headers: { get: () => null } }
    const key = new URL(url).pathname
    if (init.method === 'PUT') objects.set(key, { body: Buffer.from(init.body!), type: init.headers['content-type'] })
    if (init.method === 'DELETE') objects.delete(key)
    return { ok: true, status: 200, text: async () => '', headers: { get: () => null } }
  }
  const cfg = { endpoint: 'http://localhost:9000', region: 'us-east-1', bucket: 'b', prefix: 'me', includeAudio: true, includeSlides: true, credentials: { accessKeyId: 'a', secretAccessKey: 's' } }
  let on = true
  let busy = new Set<string>()
  const make = () => createSync({ store, indexFile: join(root, 'sync.json'), config: () => (on ? cfg : null), meetingDir: (id) => join(root, 'meetings', id),
    busy: (id) => busy.has(id), appVersion: '1.2.3', fetch: fetchFake, now: () => 1000 })
  const add = (title: string, over: Partial<Meeting> = {}) => store.createMeeting({ title, startedAt: Date.UTC(2026, 10, 29, 9), endedAt: Date.UTC(2026, 10, 29, 10), eventId: null, app: null, attendees: [], state: 'done', ...over })

  beforeEach(() => {
    store = openStore(':memory:'); root = mkdtempSync(join(tmpdir(), 'spreix-sync-')); objects = new Map(); fail = null; on = true; busy = new Set()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => { vi.restoreAllMocks(); rmSync(root, { recursive: true, force: true }) })

  it('uploads a finished meeting as meeting.json and notes.md, with its audio and slides', async () => {
    const m = add('Pricing review')
    store.setNotes(m.id, { mine: 'Ask about the discount' })
    store.addSegments([{ meetingId: m.id, track: 'them', startMs: 0, endMs: 2000, text: ' We can do ten percent.', speaker: 'Dana' }])
    const dir = join(root, 'meetings', m.id); mkdirSync(join(dir, 'slides'), { recursive: true })
    writeFileSync(join(dir, 'me.ogg'), 'audio'); writeFileSync(join(dir, 'notes.txt'), 'not uploaded')
    writeFileSync(join(dir, 'slides', 'slide-0001.png'), 'png')
    writeFileSync(join(dir, 'slides', 'index.json'), JSON.stringify({ slides: [{ file: 'slide-0001.png', atMs: 1500, text: 'Q3 pricing' }] }))
    const s = make(); s.start()
    expect(await s.tick()).toBe(4)
    const base = `/b/me/meetings/${m.id}`
    expect([...objects.keys()].sort()).toEqual([`${base}/me.ogg`, `${base}/meeting.json`, `${base}/notes.md`, `${base}/slides/slide-0001.png`])
    const doc = JSON.parse(objects.get(`${base}/meeting.json`)!.body.toString())
    expect(doc).toMatchObject({ format: 'spreix-local/meeting@1', generatedBy: { kind: 'on_device', version: '1.2.3' }, title: 'Pricing review',
      notes: { mine: 'Ask about the discount' }, transcript: [{ speaker: 'Dana', text: 'We can do ten percent.' }], slides: [{ atMs: 1500, text: 'Q3 pricing' }] })
    expect(objects.get(`${base}/notes.md`)!.type).toMatch(/^text\/markdown/)
    expect(s.status()).toMatchObject({ state: 'idle', uploaded: 4, error: null })
  })

  it('sends only what changed, and nothing while recording or while notes are written', async () => {
    const m = add('Standup')
    const s = make(); s.start()
    await s.tick()
    objects.clear()
    store.setNotes(m.id, { mine: 'changed' })
    expect(await s.tick()).toBe(2)
    objects.clear()
    expect(await s.tick()).toBe(0)
    busy.add(m.id); store.setNotes(m.id, { mine: 'again' })
    expect(await s.tick()).toBe(0)
    busy.delete(m.id)
    expect(await s.tick()).toBe(2)
    const r = add('Live', { state: 'recording', endedAt: null })
    expect(await s.tick()).toBe(0)
    store.updateMeeting(r.id, { state: 'done', endedAt: Date.now() })
    expect(await s.tick()).toBe(2)
  })

  it('says why it failed and tries again on the next tick', async () => {
    add('One')
    const s = make(); s.start()
    fail = 403
    await s.tick()
    expect(s.status()).toMatchObject({ state: 'failed', error: 'AccessDenied: Access Denied' })
    fail = null
    s.syncAll()
    expect(await s.tick()).toBe(2)
    expect(s.status().state).toBe('idle')
  })

  it('does nothing while off, and leaves the trash out', async () => {
    on = false
    add('Off')
    const s = make(); s.start()
    expect(await s.tick()).toBe(0)
    on = true
    const t = add('Trashed'); store.trashMeeting(t.id)
    s.syncAll()
    await s.tick()
    expect([...objects.keys()].some((k) => k.includes(t.id))).toBe(false)
  })

  it('writes a document other programs can read', () => {
    const doc = meetingDocument({ id: 'm', title: 'T', startedAt: 0, endedAt: null, language: 'english' } as Meeting, { mine: '', enhanced: '## Notes', edited: false },
      [{ id: 1, meetingId: 'm', track: 'me', startMs: 0, endMs: 1, text: 'hi', speaker: null, hidden: true }], [], 'v')
    expect(doc.transcript).toEqual([])
    expect(doc.notes.summary).toBe('## Notes')
  })
})
