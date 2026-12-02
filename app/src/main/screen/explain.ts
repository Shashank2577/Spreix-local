import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Llm } from '../notes/enhance'
import type { Segment } from '../../shared/types'
import { tidySaid } from '../../shared/saidTidy'
import type { SlideEntry } from './capture'

/** the most slides explained for one meeting (a long one keeps its first ones and every so many after) */
const MAX_SLIDES = 24
/** what was said around a slide: from a little before it was shown until the next one (or this long after) */
const BEFORE_MS = 15_000, AFTER_MS = 90_000, SAID_CHARS = 700, SCREEN_CHARS = 500

const clock = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/** The slides with what was said while each was up, for the model to explain */
export function explainPrompt(slides: SlideEntry[], segments: Segment[], language: string): string {
  const said = (from: number, to: number) => segments.filter((s) => s.startMs >= from && s.startMs < to)
    .map((s) => `${s.track === 'me' ? 'You' : s.speaker || 'Them'}: ${tidySaid(s.text)}`).filter((l) => !/:\s*$/.test(l)).join(' ').slice(0, SAID_CHARS)
  const parts = slides.map((s, i) => {
    const to = Math.min(slides[i + 1]?.atMs ?? Infinity, s.atMs + AFTER_MS)
    return [`<slide n="${i + 1}" shown="${clock(s.atMs)}">`, `Text read from the screen: ${s.text.trim().replace(/\n+/g, ' / ').slice(0, SCREEN_CHARS) || '(none)'}`,
      `Said while it was shown: ${said(s.atMs - BEFORE_MS, to) || '(nothing)'}`, '</slide>'].join('\n')
  })
  return [
    'These are screenshots taken during a meeting: for each, the text read from the screen (often with stray letters from icons and toolbars) and what people said while it was shown.',
    ...parts,
    `For each slide write one or two short sentences${language ? ` in ${language}` : ''}: what the screen shows (the slide or page, its key points and figures) and how it ties to what was being said. Ignore stray letters and app menus. If the screen text is unreadable, say what was being discussed while it was shown. Never invent facts. Write one line per slide, every slide, starting with its number and a colon ("1: …"), and nothing else.`,
  ].join('\n\n')
}

/** the explanations by slide number, from the model's answer; empty when it gave none that make sense */
export function parseExplanations(raw: string, count: number): Map<number, string> {
  const out = new Map<number, string>()
  const keep = (n: number, about: string) => {
    about = about.trim().replace(/^["*_\s]+|["*_\s]+$/g, '').replace(/\s+/g, ' ')
    if (Number.isInteger(n) && n >= 1 && n <= count && about.length >= 8 && !out.has(n)) out.set(n, about.slice(0, 400))
  }
  for (const line of raw.split('\n')) {
    const m = /^\s*(?:[-*]\s*)?(?:\*\*)?(?:slide\s*)?(\d{1,3})(?:\*\*)?\s*[:.)\-–]\s*(?:\*\*)?\s*(.+)$/i.exec(line)
    if (m) keep(Number(m[1]), m[2])
  }
  if (!out.size && raw.includes('{')) {
    try {
      const j = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)) as { slides?: Array<{ n?: unknown; about?: unknown }> }
      for (const x of j.slides ?? []) if (typeof x.about === 'string') keep(Number(x.n), x.about)
    } catch { /* nothing usable */ }
  }
  return out
}

const pick = <T,>(xs: T[], n: number): T[] => xs.length <= n ? xs : Array.from({ length: n }, (_, i) => xs[Math.round(i * (xs.length - 1) / (n - 1))])

/**
 * Writes an explanation onto each slide of a meeting (its "about"), from the slide's text and what was said while it was
 * up. Slides that have one keep it. Answers whether any were written.
 */
export async function explainSlides(o: { dir: string; llm: Pick<Llm, 'chat'>; segments: Segment[]; language: string; signal?: AbortSignal }): Promise<boolean> {
  const file = join(o.dir, 'slides', 'index.json')
  let all: SlideEntry[]
  try { all = (JSON.parse(readFileSync(file, 'utf8')) as { slides?: SlideEntry[] }).slides ?? [] } catch { return false }
  const todo = pick(all.filter((s) => !s.about), MAX_SLIDES)
  if (!todo.length) return false
  const raw = await o.llm.chat(explainPrompt(todo, o.segments, o.language), () => {}, { maxTokens: Math.min(1600, 90 * todo.length + 60), temperature: 0.2 })
  o.signal?.throwIfAborted()
  const got = parseExplanations(raw, todo.length)
  if (!got.size) { console.warn('SLIDES the model gave no explanations:', raw.slice(0, 400)); return false }
  // read again: capture may have added a slide meanwhile
  let now: SlideEntry[]
  try { now = (JSON.parse(readFileSync(file, 'utf8')) as { slides?: SlideEntry[] }).slides ?? [] } catch { return false }
  const byFile = new Map(todo.map((s, i) => [s.file, got.get(i + 1)]))
  const next = now.map((s) => (byFile.get(s.file) && !s.about ? { ...s, about: byFile.get(s.file) } : s))
  writeFileSync(`${file}.tmp`, JSON.stringify({ slides: next }, null, 2)); renameSync(`${file}.tmp`, file)
  console.info('SLIDES', `explained ${got.size} of ${todo.length} slides`)
  return true
}
