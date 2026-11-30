import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import type { Llm } from '../notes/enhance'
import type { Meeting, Notes, Segment } from '../store'

/**
 * The meeting as Spreix shows it: an executive summary, key topics, decisions, risks, open questions and action items,
 * written by the local notes model from the notes it already wrote (short, so this takes seconds, not minutes) and
 * kept beside the meeting as analysis.json. The model can only answer JSON in this shape (a grammar from the schema).
 * Each item is tied to the transcript line that says it best, so the recording page can show the quote and jump there.
 */

export const ANALYSIS_FILE = 'analysis.json'
export const ANALYSIS_VERSION = 2

export const analysisSchema = {
  type: 'object',
  properties: {
    executiveSummary: { type: 'string' },
    keyTopics: { type: 'array', minItems: 1, maxItems: 6, items: { type: 'object', properties: { topic: { type: 'string' }, importance: { type: 'integer', minimum: 1, maximum: 10 }, context: { type: 'string' } }, required: ['topic', 'importance', 'context'] } },
    decisions: { type: 'array', maxItems: 8, items: { type: 'string' } },
    risks: { type: 'array', maxItems: 6, items: { type: 'string' } },
    openQuestions: { type: 'array', maxItems: 6, items: { type: 'string' } },
    actionItems: { type: 'array', maxItems: 10, items: { type: 'object', properties: { title: { type: 'string' }, owner: { type: 'string' }, due: { type: 'string' }, priority: { enum: ['high', 'medium', 'low'] } }, required: ['title', 'owner', 'due', 'priority'] } },
  },
  required: ['executiveSummary', 'keyTopics', 'decisions', 'risks', 'openQuestions', 'actionItems'],
} as const

export type Evidence = { segmentId: string; timestamp: number; quote: string } | null
export type AnalysisData = {
  executiveSummary: string
  keyTopics: Array<{ topic: string; importance: number; context: string }>
  decisions: Array<{ text: string; evidence: Evidence }>
  risks: Array<{ text: string; evidence: Evidence }>
  openQuestions: Array<{ text: string; evidence: Evidence }>
  actionItems: Array<{ id: string; title: string; owner: string | null; due: string | null; priority: 'high' | 'medium' | 'low'; evidence: Evidence }>
}
export type StoredAnalysis = { version: number; createdAt: string; notesHash: string; data: AnalysisData }

export function analysisPrompt(m: Pick<Meeting, 'title'>, notes: string, people: string[]): string {
  return [
    `Here are the notes of a meeting called "${m.title || 'Untitled'}".${people.length ? ` People: ${people.join(', ')}. "You" is the person who recorded it.` : ''}`,
    '<notes>', notes.trim(), '</notes>',
    '',
    'Fill in the meeting analysis as JSON, using only what the notes say:',
    '- executiveSummary: two or three plain sentences: what the meeting was about and what came of it.',
    '- keyTopics: the main topics, most important first; importance 1 (minor) to 10 (central); context: one sentence on what was said about it.',
    '- decisions: what was decided or agreed, one short sentence each.',
    '- risks: risks, blockers or concerns raised. Empty when there were none.',
    '- openQuestions: questions left open. Empty when there were none.',
    '- actionItems: what someone said they will do: title as a short imperative ("Send the contract draft"), owner the person\'s name or "You" (empty when not known), due as said ("Friday", empty when not said), priority high, medium or low.',
    'Fill every list the notes support: each "## " section of the notes is a key topic, and each bullet under "Next steps" is an action item. Never make anything up. Write in the language of the notes.',
  ].join('\n')
}

const words = (s: string) => s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]{3,}/gu) ?? []

/** the transcript line that shares the most words with the sentence (at least two, and a third of the sentence's) */
export function bestLine(text: string, segments: Array<Pick<Segment, 'id' | 'startMs' | 'text'>>): Evidence {
  const want = new Set(words(text))
  if (!want.size) return null
  let best: (typeof segments)[number] | null = null, score = 0
  for (const s of segments) {
    const got = new Set(words(s.text))
    let n = 0
    for (const w of want) if (got.has(w)) n++
    if (n > score) { score = n; best = s }
  }
  if (!best || score < 2 || score < want.size / 3) return null
  return { segmentId: String(best.id), timestamp: best.startMs / 1000, quote: best.text.trim() }
}

/** the model's JSON, checked and tied to the transcript; null when it is not usable */
export function readAnswer(raw: string, segments: Segment[], meetingId: string): AnalysisData | null {
  let j: Record<string, unknown>
  try { j = JSON.parse(raw) } catch { return null }
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const list = (v: unknown) => (Array.isArray(v) ? v : [])
  const visible = segments.filter((s) => !s.hidden)
  const items = (v: unknown) => list(v).map(str).filter(Boolean).map((text) => ({ text, evidence: bestLine(text, visible) }))
  const summary = str(j.executiveSummary)
  if (!summary) return null
  return {
    executiveSummary: summary,
    keyTopics: list(j.keyTopics).map((t) => t as Record<string, unknown>).filter((t) => str(t.topic))
      .map((t) => ({ topic: str(t.topic), importance: Math.min(10, Math.max(1, Math.round(Number(t.importance) || 5))), context: str(t.context) })),
    decisions: items(j.decisions),
    risks: items(j.risks),
    openQuestions: items(j.openQuestions),
    actionItems: list(j.actionItems).map((a) => a as Record<string, unknown>).filter((a) => str(a.title)).map((a, i) => ({
      id: `${meetingId}:task:${i + 1}`, title: str(a.title), owner: str(a.owner) || null, due: str(a.due) || null,
      priority: (['high', 'medium', 'low'].includes(str(a.priority)) ? str(a.priority) : 'medium') as 'high' | 'medium' | 'low',
      evidence: bestLine(str(a.title), visible),
    })),
  }
}

/**
 * What the notes' own shape says, without the model: each "## " section is a topic (its first bullet the context), and
 * each bullet under "## Next steps" an action item ("- **Name:** what, by when"). Used where the model's lists are empty.
 */
export function notesStructure(md: string): { topics: AnalysisData['keyTopics']; actions: Array<{ title: string; owner: string | null; due: string | null }> } {
  const topics: AnalysisData['keyTopics'] = [], actions: Array<{ title: string; owner: string | null; due: string | null }> = []
  let section: string | null = null, first = true
  const plain = (s: string) => s.replace(/\*\*/g, '').replace(/\s+\(on screen\)/gi, '').trim()
  for (const line of md.split('\n')) {
    const h = /^##\s+(.+)$/.exec(line.trim())
    if (h) { section = plain(h[1]); first = true; if (!/^next steps$/i.test(section)) topics.push({ topic: section, importance: Math.max(1, 10 - topics.length), context: '' }); continue }
    const b = /^\s*[-*]\s+(.+)$/.exec(line)
    if (!b || !section) continue
    if (/^next steps$/i.test(section)) {
      const m = /^\*\*([^*]+?):?\*\*:?\s*(.+)$/.exec(b[1].trim())
      const rest = plain(m ? m[2] : b[1])
      const by = /,?\s+by\s+([^,.]+)[.]?$/i.exec(rest)
      actions.push({ title: (by ? rest.slice(0, by.index) : rest).replace(/[.]$/, '').trim(), owner: m ? plain(m[1]) : null, due: by ? by[1].trim() : null })
    } else if (first) { topics[topics.length - 1].context = plain(b[1]); first = false }
  }
  return { topics: topics.slice(0, 6), actions: actions.slice(0, 10) }
}

export const notesHash = (n: Notes) => createHash('sha256').update(n.enhanced ?? '').digest('hex').slice(0, 16)

export function readAnalysis(dir: string): StoredAnalysis | null {
  try { const j = JSON.parse(readFileSync(join(dir, ANALYSIS_FILE), 'utf8')); return j?.version === ANALYSIS_VERSION && j.data ? j : null } catch { return null }
}

/** writes the analysis for a meeting whose notes are written; false when the notes or the answer are not usable */
export async function analyse(d: { llm: Llm; meeting: Meeting; notes: Notes; segments: Segment[]; dir: string; people: string[] }): Promise<boolean> {
  if (!d.notes.enhanced?.trim()) return false
  const prompt = analysisPrompt(d.meeting, d.notes.enhanced, d.people)
  const t0 = performance.now()
  const raw = await d.llm.chat(prompt, () => {}, { maxTokens: 1400, temperature: 0.2, schema: analysisSchema })
  const data = readAnswer(raw, d.segments, d.meeting.id)
  // the notes' own sections and next steps where the model left a list empty
  if (data) {
    const own = notesStructure(d.notes.enhanced)
    if (!data.keyTopics.length || (data.keyTopics.length < own.topics.length && data.keyTopics.every((t) => !t.context))) data.keyTopics = own.topics
    if (!data.actionItems.length) data.actionItems = own.actions.map((a, i) => ({ id: `${d.meeting.id}:task:${i + 1}`, title: a.title, owner: a.owner, due: a.due, priority: 'medium' as const, evidence: bestLine(a.title, d.segments.filter((s) => !s.hidden)) }))
  }
  if (!data) { console.warn('ANALYSIS', `the model's answer for ${d.meeting.id} was not usable`); return false }
  const out: StoredAnalysis = { version: ANALYSIS_VERSION, createdAt: new Date().toISOString(), notesHash: notesHash(d.notes), data }
  const file = join(d.dir, ANALYSIS_FILE)
  writeFileSync(`${file}.tmp`, JSON.stringify(out, null, 2)); renameSync(`${file}.tmp`, file)
  console.info('ANALYSIS', `${d.meeting.id}: ${data.keyTopics.length} topics, ${data.decisions.length} decisions, ${data.actionItems.length} action items in ${((performance.now() - t0) / 1000).toFixed(1)} s`)
  return true
}

/** analysed with the notes as they are now */
export const analysisCurrent = (dir: string, notes: Notes): boolean => {
  if (!existsSync(join(dir, ANALYSIS_FILE))) return false
  return readAnalysis(dir)?.notesHash === notesHash(notes)
}
