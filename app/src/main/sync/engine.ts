import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { exportMarkdown } from '../autoExport'
import type { Meeting, Notes, Segment, Store } from '../store'
import type { S3Target } from './s3'
import { createS3, S3Error, type FetchLike } from './s3'

/**
 * Sync to the cloud (S3 or any service with its API): each finished meeting is uploaded under
 * <prefix>/meetings/<id>/ as meeting.json (everything about it, for other programs), notes.md (to read), and, when
 * turned on, its recording and the slides captured from the screen. Only what changed is sent again; nothing is ever
 * deleted from the bucket. Changes come from the same log as auto export (companion_changes), so every edit counts.
 * Off by default: until it is turned on, nothing leaves the computer.
 */

export type SyncConfig = S3Target & { includeAudio: boolean; includeSlides: boolean }
export type SyncStatus = { state: 'off' | 'idle' | 'syncing' | 'failed'; lastSyncedAt: number | null; uploaded: number; error: string | null; pending: number }

type Index = { cursor: number; target?: string; objects: Record<string, string>; meetings: Record<string, number> }

/** what a meeting folder may hold that is worth uploading: the two tracks, and slides */
const AUDIO = /^(me|them)\.(ogg|m4a|wav)$/
const MIME: Record<string, string> = { '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8' }

/** meeting.json: one document a program elsewhere can read without the app */
export function meetingDocument(m: Meeting, notes: Notes, segments: Segment[], slides: SlideDoc[], appVersion: string) {
  return {
    format: 'spreix-local/meeting@1',
    generatedBy: { kind: 'on_device', app: 'spreix-local', version: appVersion },
    id: m.id, title: m.title, startedAt: new Date(m.startedAt).toISOString(), endedAt: m.endedAt ? new Date(m.endedAt).toISOString() : null,
    language: m.language ?? null,
    notes: { mine: notes.mine, summary: notes.enhanced },
    transcript: segments.filter((s) => !s.hidden).map((s) => ({ track: s.track, speaker: s.speaker ?? (s.track === 'me' ? 'You' : 'Them'), startMs: s.startMs, endMs: s.endMs, text: s.text.trim() })),
    slides,
  }
}
export type SlideDoc = { file: string; atMs: number; text: string }

/** slides/index.json as the screen capture writes it (capture/screen.ts) */
export function readSlides(dir: string): SlideDoc[] {
  try {
    const j = JSON.parse(readFileSync(join(dir, 'slides', 'index.json'), 'utf8'))
    return Array.isArray(j.slides) ? j.slides.filter((s: SlideDoc) => typeof s.file === 'string').map((s: SlideDoc) => ({ file: s.file, atMs: Number(s.atMs) || 0, text: String(s.text ?? '') })) : []
  } catch { return [] }
}

const ENTITIES = new Set(['meeting', 'notes', 'segments'])
const targetKey = (t: SyncConfig) => [t.endpoint ?? '', t.region, t.bucket, t.prefix ?? '', t.credentials.accessKeyId].join('|')

export function createSync(d: {
  store: Pick<Store, 'meeting' | 'notes' | 'segments'> & { db: DatabaseSync }
  /** in app data */
  indexFile: string
  config: () => SyncConfig | null
  meetingDir: (id: string) => string
  /** its notes are being written, or it is recording: wait */
  busy: (id: string) => boolean
  appVersion: string
  fetch?: FetchLike
  now?: () => number
  onStatus?: (s: SyncStatus) => void
}) {
  const now = d.now ?? Date.now
  const load = (): Index => {
    try {
      const j = JSON.parse(readFileSync(d.indexFile, 'utf8'))
      return { cursor: Number(j.cursor) || 0, target: j.target, objects: j.objects ?? {}, meetings: j.meetings ?? {} }
    } catch { return { cursor: 0, objects: {}, meetings: {} } }
  }
  let index = load()
  const save = () => { const tmp = `${d.indexFile}.${randomUUID()}.tmp`; writeFileSync(tmp, JSON.stringify(index)); renameSync(tmp, d.indexFile) }
  const due = new Set<string>()
  let status: SyncStatus = { state: 'off', lastSyncedAt: null, uploaded: 0, error: null, pending: 0 }
  const set = (p: Partial<SyncStatus>) => { status = { ...status, ...p, pending: due.size }; d.onStatus?.(status) }
  let running: Promise<unknown> = Promise.resolve()
  const serial = <T>(f: () => Promise<T>): Promise<T> => { const p = running.then(f, f); running = p.catch(() => {}); return p }
  const head = () => Number(d.store.db.prepare('SELECT COALESCE(MAX(seq), 0) AS seq FROM companion_changes').get()?.seq ?? 0)

  /** the objects of one meeting: [key, body, type] */
  function objectsOf(cfg: SyncConfig, id: string): Array<[string, () => Buffer, string, string]> | null {
    const m = d.store.meeting(id)
    if (!m || m.trashedAt != null || m.state === 'prepared') return null
    const dir = d.meetingDir(id)
    const notes = d.store.notes(id)
    const segments = d.store.segments(id)
    const slides = readSlides(dir)
    const base = `meetings/${id}`
    const json = Buffer.from(JSON.stringify(meetingDocument(m, notes, segments, slides, d.appVersion), null, 2))
    const md = Buffer.from(exportMarkdown(m, notes, segments, false))
    const out: Array<[string, () => Buffer, string, string]> = [
      [`${base}/meeting.json`, () => json, MIME['.json'], hash(json)],
      [`${base}/notes.md`, () => md, MIME['.md'], hash(md)],
    ]
    const files = (sub: string, keep: (name: string) => boolean) => {
      const folder = join(dir, sub)
      if (!existsSync(folder)) return []
      return readdirSync(folder).filter(keep).map((name) => {
        const file = join(folder, name)
        const st = statSync(file)
        // large files are known by size and time, not read just to compare
        return [`${base}/${sub ? `${sub}/` : ''}${name}`, () => readFileSync(file), MIME[extname(name)] ?? 'application/octet-stream', `${st.size}:${st.mtimeMs}`] as [string, () => Buffer, string, string]
      })
    }
    if (cfg.includeAudio) out.push(...files('', (n) => AUDIO.test(n)))
    if (cfg.includeSlides) out.push(...files('slides', (n) => /\.(png|jpg)$/.test(n)))
    return out
  }

  async function upload(cfg: SyncConfig, ids: string[]) {
    const s3 = createS3(cfg, d.fetch)
    let uploaded = 0
    for (const id of ids) {
      if (d.busy(id)) continue
      const objs = objectsOf(cfg, id)
      due.delete(id)
      if (!objs) continue
      for (const [key, body, type, version] of objs) {
        if (index.objects[key] === version) continue
        await s3.put(key, body(), type)
        index.objects[key] = version
        uploaded++
        save()
      }
      index.meetings[id] = now()
      save()
    }
    return uploaded
  }

  const errorText = (e: unknown) => e instanceof S3Error ? `${e.code}: ${e.message}` : (e as Error).message

  return {
    status: () => ({ ...status, pending: due.size }),
    /** turned on, or a different bucket: every meeting is offered from the start */
    start() {
      const cfg = d.config()
      if (!cfg) { set({ state: 'off' }); return }
      const key = targetKey(cfg)
      if (index.target !== key) { index = { cursor: 0, target: key, objects: {}, meetings: {} }; save() }
      set({ state: 'idle', error: null })
    },
    /** proves the keys can write there */
    check: async () => {
      const cfg = d.config()
      if (!cfg) throw new Error('Sync is off')
      await createS3(cfg, d.fetch).check()
    },
    /** read new changes and upload what changed; every few seconds */
    tick: () => serial(async () => {
      const cfg = d.config()
      if (!cfg) { if (status.state !== 'off') set({ state: 'off' }); return 0 }
      if (index.target !== targetKey(cfg)) { index = { cursor: 0, target: targetKey(cfg), objects: {}, meetings: {} }; save() }
      const top = head()
      if (top < index.cursor) index.cursor = 0
      if (top > index.cursor) {
        const rows = d.store.db.prepare('SELECT entity, entity_id FROM companion_changes WHERE seq > ? AND seq <= ?').all(index.cursor, top)
        for (const r of rows) if (ENTITIES.has(String(r.entity))) due.add(String(r.entity_id))
        index.cursor = top
        save()
      }
      // only meetings that are done: recording ones and those with notes being written wait for the next tick
      const ready = [...due].filter((id) => { const m = d.store.meeting(id); return !m || (m.state !== 'recording' && !d.busy(id)) })
      if (!ready.length) { if (status.state === 'syncing') set({ state: 'idle' }); return 0 }
      set({ state: 'syncing' })
      try {
        const n = await upload(cfg, ready)
        set({ state: 'idle', lastSyncedAt: now(), uploaded: status.uploaded + n, error: null })
        return n
      } catch (e) {
        set({ state: 'failed', error: errorText(e) })
        return 0
      }
    }),
    /** every meeting outside the Trash */
    syncAll: () => {
      const ids = d.store.db.prepare("SELECT id FROM meetings WHERE trashed_at IS NULL AND state != 'prepared'").all().map((r) => String(r.id))
      for (const id of ids) due.add(id)
      set({})
    },
  }
}

const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex')
