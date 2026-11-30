import type { Meeting, Notes, Segment } from '../store'
import type { AnalysisData, Evidence, StoredAnalysis } from '../analysis'
import type { SlideEntry } from '../screen/capture'

/**
 * The local meetings in the shapes the Spreix screens read from its backend (spreix-notetaker-apps' mock-server
 * mirrors the real handlers): a recording, its analysis (transcript, speakers, summary, highlights, tasks), talk time,
 * the live feed and tasks. Pure functions: the route table (index.ts) gathers the data, these shape it.
 */

export type RecordingStatus = 'recording' | 'processing' | 'completed' | 'failed'
export const iso = (ms: number | null | undefined) => (ms == null ? null : new Date(ms).toISOString())

/** the call app the meeting was in, as Spreix names platforms */
export function platformOf(app: string | null): string | null {
  if (!app) return null
  const a = app.toLowerCase()
  if (a.includes('zoom')) return 'zoom'
  if (a.includes('teams')) return 'teams'
  if (a.includes('meet') || a.includes('chrome') || a.includes('browser')) return 'meet'
  if (a.includes('webex')) return 'webex'
  return null
}

export function durationSeconds(m: Meeting, segments: Segment[]): number | null {
  if (m.durationMs != null) return Math.round(m.durationMs / 1000)
  if (m.endedAt != null) return Math.max(0, Math.round((m.endedAt - m.startedAt) / 1000))
  const last = segments.reduce((n, s) => Math.max(n, s.endMs), 0)
  return last ? Math.round(last / 1000) : null
}

/** a speaker per voice: the person recording ("me"), each name the call app showed, and "Them" for the rest */
export type Speaker = { id: string; analysisId: string; speakerLabel: string; inferredName: string | null; userRenamedTo: string | null; confidence: number | null }
export function speakersOf(meetingId: string, segments: Segment[], myName: string): { speakers: Speaker[]; idOf: (s: Segment) => string } {
  const analysisId = `${meetingId}:analysis`
  const keyOf = (s: Segment) => (s.track === 'me' ? 'me' : s.speaker ? `name:${s.speaker}` : 'them')
  const order: string[] = []
  for (const s of segments) { const k = keyOf(s); if (!order.includes(k)) order.push(k) }
  const speakers = order.map((k, i) => ({
    id: `${meetingId}:sp:${i + 1}`, analysisId, speakerLabel: `Speaker ${i + 1}`,
    inferredName: k === 'me' ? (myName || 'You') : k === 'them' ? 'Them' : k.slice(5), userRenamedTo: null, confidence: k === 'them' ? null : 1,
  }))
  const byKey = new Map(order.map((k, i) => [k, speakers[i].id]))
  return { speakers, idOf: (s) => byKey.get(keyOf(s))! }
}

export function listItem(m: Meeting, o: { segments: Segment[]; status: RecordingStatus; hasAnalysis: boolean; projectId?: string | null }) {
  const people = new Set(o.segments.filter((s) => s.track === 'them').map((s) => s.speaker ?? 'them'))
  return {
    id: m.id, title: m.title || 'Untitled meeting', createdAt: iso(m.startedAt), startedAt: iso(m.startedAt),
    durationSeconds: durationSeconds(m, o.segments), participantCount: Math.max(m.attendees.length, 1 + people.size),
    status: o.status, hasAnalysis: o.hasAnalysis, platform: platformOf(m.app), source: 'desktop', projectId: o.projectId ?? null,
  }
}

const refOf = (e: Evidence) => (e ? [{ segmentId: e.segmentId, timestamp: e.timestamp, quote: e.quote, match: 'found' as const, v: 1 as const }] : [])

export function analysisOf(m: Meeting, notes: Notes, segments: Segment[], stored: StoredAnalysis | null, myName: string, status: RecordingStatus) {
  const analysisId = `${m.id}:analysis`
  const visible = segments.filter((s) => !s.hidden)
  const { speakers, idOf } = speakersOf(m.id, visible, myName)
  const byId = new Map(speakers.map((s) => [s.id, s]))
  const created = iso(m.startedAt)
  const a: AnalysisData | null = stored?.data ?? null
  const seg = visible.map((s) => ({
    id: String(s.id), transcriptId: `${m.id}:transcript`, speakerId: idOf(s), startTime: s.startMs / 1000, endTime: s.endMs / 1000,
    text: s.text.trim(), editedText: null, confidence: null, speaker: byId.get(idOf(s)),
  }))
  const highlight = (type: string) => (x: { text: string; evidence: Evidence }, i: number) => ({
    id: `${m.id}:${type}:${i + 1}`, analysisId, type, content: x.text, timestamp: x.evidence?.timestamp ?? null, evidenceRefs: refOf(x.evidence),
  })
  return {
    id: analysisId, userId: 'local', recordingId: m.id, fileName: null, fileType: null, mode: 'local',
    status: a ? 'completed' : status === 'failed' ? 'failed' : status === 'completed' ? 'completed' : 'processing',
    createdAt: created, updatedAt: stored?.createdAt ?? created,
    transcript: { id: `${m.id}:transcript`, analysisId, fullText: seg.map((s) => s.text).join(' '), durationSeconds: durationSeconds(m, segments), segments: seg },
    speakers,
    summary: a ? { id: `${m.id}:summary`, analysisId, executiveSummary: a.executiveSummary, keyTopics: a.keyTopics, notes: notes.enhanced } : notes.enhanced ? { id: `${m.id}:summary`, analysisId, executiveSummary: firstParagraph(notes.enhanced), keyTopics: [] } : null,
    tasks: (a?.actionItems ?? []).map((t) => ({
      id: t.id, analysisId, title: t.title, description: null, dueDate: null, dueDateRaw: t.due, ownerEntityId: null, ownerName: t.owner ?? undefined,
      status: 'pending', priority: t.priority, confidence: 0.8, mentionedAt: t.evidence ? [{ segmentId: t.evidence.segmentId, timestamp: t.evidence.timestamp, context: t.evidence.quote }] : [], relatedEntityIds: [],
    })),
    highlights: a ? [...a.decisions.map(highlight('decision')), ...a.risks.map(highlight('risk')), ...a.openQuestions.map(highlight('question'))] : [],
    insights: [], entities: [], steps: [], importantSegments: [],
  }
}

/** the first paragraph of Markdown notes, without its heading marks, for a summary while the analysis is not there */
export function firstParagraph(md: string): string {
  const lines = md.split('\n').map((l) => l.replace(/^#+\s*|^[-*]\s+/, '').replace(/\*\*/g, '').trim()).filter(Boolean)
  return lines.slice(0, 3).join(' ').slice(0, 600)
}

export function talkTime(segments: Segment[], speakers: ReturnType<typeof speakersOf>) {
  const secs = new Map<string, number>()
  for (const s of segments.filter((x) => !x.hidden)) { const id = speakers.idOf(s); secs.set(id, (secs.get(id) ?? 0) + (s.endMs - s.startMs) / 1000) }
  const total = [...secs.values()].reduce((a, b) => a + b, 0)
  return {
    totalSeconds: Math.round(total),
    speakers: speakers.speakers.map((sp) => ({ speakerLabel: sp.speakerLabel, displayName: sp.inferredName ?? sp.speakerLabel, seconds: Math.round(secs.get(sp.id) ?? 0), percent: total ? Math.round(((secs.get(sp.id) ?? 0) / total) * 100) : 0 })),
  }
}

export function liveSegments(m: Meeting, segments: Segment[], myName: string) {
  const sp = speakersOf(m.id, segments.filter((s) => !s.hidden), myName)
  const name = new Map(sp.speakers.map((s) => [s.id, s.inferredName]))
  return segments.filter((s) => !s.hidden).map((s) => ({
    id: `${m.id}:live:${s.id}`, speakerLabel: sp.speakers.find((x) => x.id === sp.idOf(s))?.speakerLabel ?? null, speakerName: name.get(sp.idOf(s)) ?? null,
    text: s.text.trim(), startTime: s.startMs / 1000, endTime: s.endMs / 1000, confidence: null, isFinal: true, createdAt: iso(m.startedAt + s.endMs),
  }))
}

/** slides captured on screen, as the recording page's filmstrip takes frames */
export function visualsOf(m: Meeting, slides: SlideEntry[], urlOf: (file: string) => string) {
  return slides.map((s, i) => ({ id: `${m.id}:frame:${i + 1}`, tMs: s.atMs, imageKey: s.file, url: urlOf(s.file), source: 'screen', phash: null, caption: s.text.split('\n').find((l) => l.trim()) ?? null, entities: undefined, createdAt: iso(m.startedAt + s.atMs) }))
}

/** a local task: the analysis's action item and what the person changed about it */
export type TaskState = { status?: string; title?: string; priority?: string; dueDate?: string | null; deleted?: boolean }
export function taskOf(m: Meeting, t: AnalysisData['actionItems'][number], st: TaskState | undefined, created: string) {
  return {
    id: t.id, title: st?.title ?? t.title, status: st?.status ?? 'pending', priority: st?.priority ?? t.priority, dueDate: st?.dueDate ?? null,
    createdAt: created, updatedAt: created, source: 'ai_extracted' as const,
    recording: { id: m.id, title: m.title || 'Untitled meeting', platform: platformOf(m.app) },
    owner: t.owner ? { id: `owner:${t.owner}`, name: t.owner, type: 'person' } : null, project: null,
  }
}
