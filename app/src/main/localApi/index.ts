import { createHash } from 'node:crypto'
import { existsSync, openSync, readFileSync, readSync, closeSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Meeting, Segment, Store } from '../store'
import { readAnalysis } from '../analysis'
import { readIndex } from '../screen/capture'
import { analysisOf, iso, listItem, platformOf, liveSegments, speakersOf, talkTime, taskOf, visualsOf, type RecordingStatus, type TaskState } from './shapes'

/**
 * The Spreix backend, on this computer: the Spreix screens call `/api/...` as they do against the cloud, and this
 * answers from the local meetings (the app-only spreix-api:// scheme, so no network port is opened). Cloud-only
 * features (bots, teams, billing, integrations) answer empty, never a made-up success. Anything not known answers 501
 * with its path, so a missing route shows up instead of an empty screen.
 */

export const API_SCHEME = 'spreix-api'
const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', 'Access-Control-Expose-Headers': 'ETag' }
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...HEADERS, ...extra } })
const fail = (status: number, code: string, message: string) => json({ error: { code, message } }, status)

export type LocalApiDeps = {
  store: Store
  meetingDir: (id: string) => string
  myName: () => string
  /** notes being waited for or written: the recording is still processing */
  notesBusy: (id: string) => boolean
  /** its transcript is still being made */
  transcribing: (id: string) => boolean
  /** one question about a meeting, streamed (chat.ts ask) */
  ask: (meetingId: string, question: string, history: Array<{ question: string; answer: string }>, onStep: (label: string) => void) => AsyncIterable<string>
  /** the two tracks mixed into one file to play, made on first use */
  mixAudio: (id: string) => Promise<string | null>
  tasksFile: string
  appVersion: string
  /** start recording now (the desktop app's own recorder: mic and the computer's sound) */
  start: (title?: string) => Promise<{ id: string } | { error: string }>
  stop: (id: string) => boolean
  /** the models this computer needs, and how far their download is (Setup's state) */
  setup: () => unknown
  /** the dictation, screen and voice settings live in the desktop app; the screens read and change them here */
  settings: { get: () => Record<string, unknown>; set: (patch: Record<string, unknown>) => Record<string, unknown> }
}

type Ctx = { url: URL; params: Record<string, string>; req: Request; body: () => Promise<Record<string, unknown>> }
type Route = [string, RegExp, string[], (c: Ctx) => Response | Promise<Response>]

export function createLocalApi(d: LocalApiDeps) {
  const meeting = (id: string): Meeting | null => { const m = d.store.meeting(id); return m && m.trashedAt == null && m.state !== 'prepared' ? m : null }
  const status = (m: Meeting): RecordingStatus => {
    if (m.state === 'recording') return 'recording'
    if (d.transcribing(m.id) || m.transcriptionPending || d.notesBusy(m.id)) return 'processing'
    const notes = d.store.notes(m.id)
    if (notes.enhanced && !readAnalysis(d.meetingDir(m.id))) return 'processing'
    return 'completed'
  }
  const all = () => d.store.meetings({ limit: 10_000 }).filter((m) => m.trashedAt == null && m.state !== 'prepared')
  const item = (m: Meeting) => { const segs = d.store.segments(m.id); return listItem(m, { segments: segs, status: status(m), hasAnalysis: !!readAnalysis(d.meetingDir(m.id)) }) }

  const tasksState = (): Record<string, TaskState> => { try { return JSON.parse(readFileSync(d.tasksFile, 'utf8')) } catch { return {} } }
  const saveTasks = (s: Record<string, TaskState>) => { writeFileSync(`${d.tasksFile}.tmp`, JSON.stringify(s)); renameSync(`${d.tasksFile}.tmp`, d.tasksFile) }
  const allTasks = () => {
    const st = tasksState()
    return all().flatMap((m) => {
      const a = readAnalysis(d.meetingDir(m.id))
      return (a?.data.actionItems ?? []).filter((t) => !st[t.id]?.deleted).map((t) => taskOf(m, t, st[t.id], a!.createdAt))
    })
  }

  const user = () => ({ userId: 'local', email: '', name: d.myName() || 'You', avatarUrl: null, isDemo: false, isAdmin: false, impersonating: false, realEmail: null })

  const detail = (m: Meeting) => {
    const segs = d.store.segments(m.id)
    const st = status(m)
    const stored = readAnalysis(d.meetingDir(m.id))
    const analysis = analysisOf(m, d.store.notes(m.id), segs, stored, d.myName(), st)
    const mix = existsSync(join(d.meetingDir(m.id), 'me.ogg')) || existsSync(join(d.meetingDir(m.id), 'them.ogg')) || existsSync(join(d.meetingDir(m.id), 'me.wav'))
    return {
      ...item(m), userId: 'local', organizationId: null, scheduledMeetingId: null, meetingUrl: null, botName: null,
      endedAt: iso(m.endedAt), storageProvider: 'local', storageBucket: null, storageKey: null,
      storageUrl: mix && m.state !== 'recording' ? `${API_SCHEME}://local/media/${m.id}/mix.wav` : null, signedUrl: null, sourceUrl: null,
      fileSizeBytes: null, liveTranscriptEnabled: m.state === 'recording', updatedAt: iso(m.endedAt ?? m.startedAt),
      participants: m.attendees.map((a, i) => ({ id: `${m.id}:p:${i + 1}`, name: a.name ?? a.email ?? '', email: a.email ?? null, avatarUrl: null })),
      participantRecords: [], consentNotices: [], project: undefined,
      analyses: segs.length || stored ? [analysis] : [],
      _count: { participantRecords: m.attendees.length },
    }
  }

  const routes: Route[] = []
  const on = (method: string, path: string, h: Route[3]) => {
    const names: string[] = []
    const re = new RegExp('^' + path.replace(/:(\w+)/g, (_x, n) => { names.push(n); return '([^/]+)' }) + '$')
    routes.push([method, re, names, h])
  }

  // ── who and what ──
  on('GET', '/api/auth/session', () => json({ session: user() }))
  on('GET', '/api/user/settings', () => json({ data: { name: d.myName(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } }))
  on('GET', '/api/config', () => json({ data: { local: true, version: d.appVersion } }))
  on('GET', '/api/org/flags', () => json({ data: {} }))
  on('GET', '/api/stats/dashboard', () => {
    const ms = all()
    const minutes = Math.round(ms.reduce((n, m) => n + (m.durationMs ?? (m.endedAt ? m.endedAt - m.startedAt : 0)), 0) / 60_000)
    return json({ totalRecordings: ms.length, totalMinutes: minutes, liveRecordings: ms.filter((m) => m.state === 'recording').length, scheduledToday: 0, storageUsed: 0, recentRecordings: ms.slice(0, 5).map(item) })
  })

  // ── recordings ──
  on('GET', '/api/recordings', ({ url }) => {
    const q = (url.searchParams.get('search') ?? url.searchParams.get('q') ?? '').trim().toLowerCase()
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 20))
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1)
    let ms = all()
    if (q) ms = ms.filter((m) => m.title.toLowerCase().includes(q))
    const data = ms.slice((page - 1) * limit, page * limit).map(item)
    return json({ data, meta: { total: ms.length, page, limit, hasMore: page * limit < ms.length } })
  })
  on('GET', '/api/recordings/:id', ({ params }) => { const m = meeting(params.id); return m ? json(detail(m)) : fail(404, 'E3101', 'Recording not found') })
  on('PATCH', '/api/recordings/:id', async ({ params, body }) => {
    const m = meeting(params.id); if (!m) return fail(404, 'E3101', 'Recording not found')
    const b = await body()
    if (typeof b.title === 'string' && b.title.trim()) d.store.updateMeeting(m.id, { title: b.title.trim().slice(0, 200), titleSource: 'user' as Meeting['titleSource'] })
    return json(detail(meeting(m.id)!))
  })
  on('DELETE', '/api/recordings/:id', ({ params }) => {
    const m = meeting(params.id); if (!m) return fail(404, 'E3101', 'Recording not found')
    if (m.state === 'recording') return fail(409, 'E3104', 'Stop the recording first')
    d.store.trashMeeting(m.id)
    return json({ success: true })
  })
  on('GET', '/api/recordings/:id/visuals', ({ params }) => {
    const m = meeting(params.id); if (!m) return fail(404, 'E3101', 'Recording not found')
    return json({ data: { visuals: visualsOf(m, readIndex(d.meetingDir(m.id)), (f) => `${API_SCHEME}://local/media/${m.id}/slides/${encodeURIComponent(f)}`), speakerSegments: [] } })
  })
  on('GET', '/api/recordings/:id/talk-time', ({ params }) => {
    const m = meeting(params.id); if (!m) return fail(404, 'E3101', 'Recording not found')
    const segs = d.store.segments(m.id).filter((s) => !s.hidden)
    return json(talkTime(segs, speakersOf(m.id, segs, d.myName())))
  })
  on('GET', '/api/recordings/:id/live', ({ params, url }) => {
    const m = meeting(params.id); if (!m) return fail(404, 'E3101', 'Recording not found')
    const segs = liveSegments(m, d.store.segments(m.id), d.myName())
    const after = Number(url.searchParams.get('after') ?? '-1')
    const fresh = segs.filter((_s, i) => i > after)
    return json({ recording: { id: m.id, status: m.state === 'recording' ? 'recording' : 'completed', title: m.title || 'Meeting', startedAt: iso(m.startedAt), endedAt: iso(m.endedAt), platform: platformOf(m.app), errorMessage: null }, segments: url.searchParams.get('after') ? fresh : segs, cursor: String(segs.length - 1) })
  })
  on('GET', '/api/recordings/:id/participants', () => json({ data: [] }))
  // what is left to do for a recording that is processing: the transcript, the notes, then the summary and action items
  on('GET', '/api/analyses/:aid/progress', ({ params }) => {
    const m = meeting(params.aid.replace(/:analysis$/, '')); if (!m) return fail(404, 'E3101', 'Analysis not found')
    const transcribed = m.state !== 'recording' && !d.transcribing(m.id) && !m.transcriptionPending
    const notes = !!d.store.notes(m.id).enhanced && !d.notesBusy(m.id)
    const analysed = !!readAnalysis(d.meetingDir(m.id))
    const done = [transcribed, notes, analysed]
    const names = ['Transcript', 'Notes', 'Summary and action items']
    const current = done.indexOf(false)
    const steps = names.map((name, i) => ({ stepNumber: i + 1, stepId: ['transcript', 'notes', 'analysis'][i], name, description: 'On this computer', status: done[i] ? 'completed' : i === current ? 'processing' : 'pending' }))
    const completed = done.filter(Boolean).length
    return json({ analysisId: params.aid, status: completed === 3 ? 'completed' : 'processing', currentStep: current < 0 ? null : current + 1, totalSteps: 3, completedSteps: completed, failedSteps: 0,
      progressPercent: Math.round((completed / 3) * 100), steps, isComplete: completed === 3, isFailed: false, isProcessing: completed < 3, currentStepName: current < 0 ? null : names[current] })
  })
  on('GET', '/api/recordings/:id/speakers', ({ params }) => {
    const m = meeting(params.id); if (!m) return fail(404, 'E3101', 'Recording not found')
    const segs = d.store.segments(m.id).filter((s) => !s.hidden)
    const sp = speakersOf(m.id, segs, d.myName())
    const tt = talkTime(segs, sp)
    return json({ data: { analysisId: `${m.id}:analysis`, participants: [], speakers: sp.speakers.map((s, i) => ({
      id: s.id, label: s.speakerLabel, inferredName: s.inferredName, userRenamedTo: s.userRenamedTo, confidence: s.confidence,
      talkTimeSeconds: tt.speakers[i].seconds, segmentCount: segs.filter((x) => sp.idOf(x) === s.id).length,
      sampleSegments: segs.filter((x) => sp.idOf(x) === s.id).slice(0, 3).map((x) => ({ startTime: x.startMs / 1000, endTime: x.endMs / 1000, text: x.text.trim() })), mappedParticipantId: null,
    })) } })
  })
  // the person's own notes ("My notes" in the base app), with the ETag the Spreix notes editor sends back
  const etag = (s: string) => `"${createHash('sha256').update(s).digest('hex').slice(0, 16)}"`
  on('GET', '/api/recordings/:id/notes', ({ params }) => {
    const m = meeting(params.id); if (!m) return fail(404, 'E3101', 'Recording not found')
    const mine = d.store.notes(m.id).mine
    return mine ? json({ data: { markdown: mine, etag: etag(mine), updatedAt: iso(m.endedAt ?? m.startedAt) } }, 200, { ETag: etag(mine) }) : json({ data: { markdown: '', etag: null, updatedAt: null } })
  })
  on('PUT', '/api/recordings/:id/notes', async ({ params, body, req }) => {
    const m = meeting(params.id); if (!m) return fail(404, 'E3101', 'Recording not found')
    const b = await body()
    if (typeof b.markdown !== 'string') return fail(400, 'E1001', 'markdown is required')
    const current = d.store.notes(m.id).mine
    const ifMatch = req.headers.get('if-match')
    if (current && ifMatch && ifMatch !== etag(current)) return json({ error: { code: 'E3130', message: 'Notes changed since you loaded them', context: { current: { markdown: current, etag: etag(current), updatedAt: null } } } }, 412)
    d.store.setNotes(m.id, { mine: b.markdown })
    return json({ data: { markdown: b.markdown, etag: etag(b.markdown), updatedAt: new Date().toISOString() } }, 200, { ETag: etag(b.markdown) })
  })
  on('GET', '/api/recordings/:id/suggested-agent', () => fail(409, 'E3123', 'Documents from agents are not available on this computer yet'))
  on('GET', '/api/recordings/:id/recap', () => fail(404, 'E3101', 'No recap'))

  // ── Ask: one conversation per meeting, kept with the meeting (chat_turns) ──
  on('GET', '/api/recordings/:id/chat', ({ params, url }) => {
    const m = meeting(params.id); if (!m) return fail(404, 'E3101', 'Recording not found')
    const turns = d.store.chatTurns(m.id).filter((t) => t.answer)
    if (url.searchParams.get('conversationId')) {
      return json({ data: { id: m.id, messages: turns.flatMap((t) => [
        { id: `q${t.id}`, role: 'user', content: t.question, createdAt: iso(m.startedAt) },
        { id: `a${t.id}`, role: 'assistant', content: t.answer.replace(/\*\*(.+?)\*\*/g, '$1'), citations: [], createdAt: iso(m.startedAt) },
      ]) } })
    }
    return json({ data: turns.length ? [{ id: m.id }] : [] })
  })
  on('POST', '/api/recordings/:id/chat', async ({ params, body, req }) => {
    const m = meeting(params.id); if (!m) return fail(404, 'E3101', 'Recording not found')
    const b = await body()
    const question = typeof b.message === 'string' ? b.message.trim().slice(0, 4000) : ''
    if (!question) return fail(400, 'E1001', 'message is required')
    const history = d.store.chatTurns(m.id).filter((t) => t.answer).slice(-6).map((t) => ({ question: t.question, answer: t.answer }))
    const turn = d.store.addChatTurn(m.id, question)
    const enc = new TextEncoder()
    const frame = (event: string, data: unknown) => enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    const streaming = (req.headers.get('accept') ?? '').includes('text/event-stream')
    const run = async (stage: (label: string) => void) => {
      let answer = ''
      for await (const t of d.ask(m.id, question, history, stage)) answer += t
      // the Spreix panel shows answers as plain text: no Markdown marks
      answer = answer.replace(/\*\*(.+?)\*\*/g, '$1').trim()
      d.store.setChatAnswer(turn, answer)
      return { response: { content: answer || "I couldn't find that in this meeting.", citations: [], groundingStatus: null, suggestedQuestions: [] }, conversationId: m.id }
    }
    if (!streaming) { try { return json(await run(() => {})) } catch (e) { d.store.deleteChatTurn(turn); return fail(500, 'E5000', (e as Error).message) } }
    const stream = new ReadableStream<Uint8Array>({
      async start(c) {
        // the model can take minutes to load and read on a slow computer: say so every 15 s, so the screen never gives up
        let label = 'Reading the meeting on this computer'
        const beat = setInterval(() => { try { c.enqueue(frame('stage', { id: 'step', label })) } catch { /* closed */ } }, 15_000)
        try {
          c.enqueue(frame('stage', { id: 'model', label }))
          const out = await run((l) => { label = l; c.enqueue(frame('stage', { id: 'step', label })) })
          c.enqueue(frame('answer', out))
        } catch (e) { d.store.deleteChatTurn(turn); c.enqueue(frame('error', { message: (e as Error).message })) } finally { clearInterval(beat) }
        c.close()
      },
    })
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', ...HEADERS } })
  })

  // ── recording on this computer ──
  on('POST', '/api/local/recordings', async ({ body }) => {
    const b = await body()
    const r = await d.start(typeof b.title === 'string' ? b.title.trim().slice(0, 200) : undefined)
    if ('error' in r) return fail(r.error === 'busy' ? 409 : 503, r.error === 'busy' ? 'E3105' : 'E3106', r.error === 'busy' ? 'A meeting is already recording' : `Could not start recording (${r.error})`)
    return json({ data: { id: r.id } }, 201)
  })
  on('POST', '/api/recordings/:id/stop', ({ params }) => {
    const m = meeting(params.id); if (!m) return fail(404, 'E3101', 'Recording not found')
    if (m.state !== 'recording') return json({ data: { status: 'completed' } })
    return d.stop(m.id) ? json({ data: { status: 'stopping' } }, 202) : fail(409, 'E3104', 'Not recording')
  })
  on('GET', '/api/local/setup', () => json({ data: d.setup() }))
  on('GET', '/api/local/settings', () => json({ data: d.settings.get() }))
  on('PATCH', '/api/local/settings', async ({ body }) => json({ data: d.settings.set(await body()) }))

  // ── tasks: the analyses' action items, with what the person changed ──
  on('GET', '/api/tasks', () => { const tasks = allTasks(); return json({ tasks, total: tasks.length }) })
  on('PATCH', '/api/tasks/:id', async ({ params, body }) => {
    const b = await body()
    const st = tasksState()
    const id = decodeURIComponent(params.id)
    const next: TaskState = { ...st[id] }
    if (typeof b.status === 'string') next.status = b.status === 'done' ? 'completed' : b.status
    if (typeof b.title === 'string' && b.title.trim()) next.title = b.title.trim()
    if (typeof b.priority === 'string') next.priority = b.priority
    if (b.dueDate === null || typeof b.dueDate === 'string') next.dueDate = b.dueDate as string | null
    st[id] = next; saveTasks(st)
    const t = allTasks().find((x) => x.id === id)
    return t ? json({ task: t, data: t }) : fail(404, 'E3201', 'Task not found')
  })
  on('DELETE', '/api/tasks/:id', ({ params }) => { const st = tasksState(); const id = decodeURIComponent(params.id); st[id] = { ...st[id], deleted: true }; saveTasks(st); return json({ success: true }) })
  on('GET', '/api/saved-items', () => json({ data: allTasks().map((t) => ({ id: t.id, userTitle: t.title, userStatus: t.status, userDueDate: t.dueDate, sourceTask: { title: t.title }, createdAt: t.createdAt })) }))

  // ── search ──
  on('GET', '/api/search/global', ({ url }) => {
    const q = (url.searchParams.get('q') ?? '').trim()
    const limit = Math.min(20, Number(url.searchParams.get('limit')) || 8)
    if (q.length < 2) return json({ recordings: [], projects: [], documents: [], vectors: [], moments: [] })
    const seen = new Set<string>(), out: Array<{ id: string; title: string; projectId: null; createdAt: string | null }> = []
    const add = (m: Meeting | null | undefined) => { if (m && !seen.has(m.id) && m.trashedAt == null && m.state !== 'prepared') { seen.add(m.id); out.push({ id: m.id, title: m.title || 'Untitled meeting', projectId: null, createdAt: iso(m.startedAt) }) } }
    for (const m of all()) if (m.title.toLowerCase().includes(q.toLowerCase())) add(m)
    // the passages that match, from notes and transcripts, as the search box shows them
    const vectors: Array<{ documentId: string; content: string; score: number; source: 'recording'; sourceId: string; startSeconds: null; sourceTitle: string | null }> = []
    for (const [i, hit] of d.store.search(q, 50).entries()) {
      const m = d.store.meeting(hit.meetingId)
      if (!m || m.trashedAt != null || m.state === 'prepared') continue
      add(m)
      if (vectors.length < limit) vectors.push({ documentId: `${m.id}:${i}`, content: hit.snippet.replace(/[\u0002\u0003]/g, ''), score: 1 - i / 100, source: 'recording', sourceId: m.id, startSeconds: null, sourceTitle: m.title || 'Untitled meeting' })
    }
    return json({ recordings: out.slice(0, limit), projects: [], documents: [], vectors, moments: [] })
  })

  // ── what exists only in the cloud: empty, so the screens show their empty states ──
  for (const [path, body] of [
    ['/api/notifications', { notifications: [], unreadCount: 0 }], ['/api/projects', { data: [], total: 0 }], ['/api/calendar', { accounts: [] }],
    ['/api/meetings/scheduled', { data: [], total: 0 }], ['/api/meetings/context', { data: null }], ['/api/team/presence', { members: [] }],
    ['/api/apikeys', { keys: [], orgKeys: [], canManageOrgKeys: false }], ['/api/agents', []], ['/api/generated-documents', { success: true, data: [] }],
    ['/api/threads', { data: [], total: 0 }], ['/api/documents', { data: [], total: 0 }], ['/api/auth/sessions', { data: [] }],
  ] as const) on('GET', path, () => json(body))

  // ── files: the meeting's audio (both sides in one file) and its slides ──
  on('GET', '/media/:id/mix.wav', async ({ params, req }) => {
    const m = meeting(params.id); if (!m || m.state === 'recording') return fail(404, 'E3101', 'Recording not found')
    const file = await d.mixAudio(m.id)
    return file ? ranged(file, 'audio/wav', req.headers.get('range')) : fail(404, 'E3101', 'No audio')
  })
  on('GET', '/media/:id/slides/:file', ({ params }) => {
    const m = meeting(params.id); const f = decodeURIComponent(params.file)
    if (!m || !/^slide-\d{4}\.png$/.test(f)) return fail(404, 'E3101', 'Not found')
    const path = join(d.meetingDir(m.id), 'slides', f)
    return existsSync(path) ? new Response(readFileSync(path), { headers: { 'Content-Type': 'image/png', ...HEADERS } }) : fail(404, 'E3101', 'Not found')
  })

  return {
    async handle(req: Request): Promise<Response> {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS })
      const url = new URL(req.url)
      const path = url.pathname.replace(/\/+$/, '') || '/'
      for (const [method, re, names, h] of routes) {
        if (method !== req.method) continue
        const hit = re.exec(path)
        if (!hit) continue
        const params = Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(hit[i + 1])]))
        let parsed: Record<string, unknown> | null = null
        const body = async () => (parsed ??= await req.json().catch(() => ({})) as Record<string, unknown>)
        try { return await h({ url, params, req, body }) } catch (e) { console.error('LOCAL API', req.method, path, e); return fail(500, 'E5000', 'Something went wrong on this computer') }
      }
      return fail(501, 'E5010', `Not available on this computer: ${req.method} ${path}`)
    },
  }
}

/** a file, or the byte range the player asked for (it seeks with Range) */
function ranged(file: string, type: string, range: string | null): Response {
  const size = statSync(file).size
  const m = range && /bytes=(\d*)-(\d*)/.exec(range)
  if (!m) return new Response(readFileSync(file), { headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes', ...HEADERS } })
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
  const end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1
  const buf = Buffer.alloc(Math.max(0, end - start + 1))
  const fd = openSync(file, 'r'); try { readSync(fd, buf, 0, buf.length, start) } finally { closeSync(fd) }
  return new Response(buf, { status: 206, headers: { 'Content-Type': type, 'Content-Length': String(buf.length), 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', ...HEADERS } })
}

/** the two tracks (16 kHz mono each) summed into one 16-bit WAV */
export async function mixTracks(out: string, tracks: Array<AsyncIterable<Float32Array>>): Promise<void> {
  const parts: Float32Array[][] = []
  for (const t of tracks) { const p: Float32Array[] = []; for await (const c of t) p.push(c); parts.push(p) }
  const flat = parts.map((p) => { const n = p.reduce((a, c) => a + c.length, 0); const f = new Float32Array(n); let o = 0; for (const c of p) { f.set(c, o); o += c.length } return f })
  const len = Math.max(0, ...flat.map((f) => f.length))
  const b = Buffer.alloc(44 + len * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + len * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(len * 2, 40)
  for (let i = 0; i < len; i++) { let v = 0; for (const f of flat) v += f[i] ?? 0; b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2) }
  writeFileSync(`${out}.tmp`, b); renameSync(`${out}.tmp`, out)
}

export type { Segment }
