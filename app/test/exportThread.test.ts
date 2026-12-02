import { describe, expect, it } from 'vitest'
import { threadMarkdown, transcriptWithSlides } from '../src/shared/exportNotes'
import { bubbles } from '../src/shared/transcript'

describe('a thread as Markdown', () => {
  it('has each question, its answer and the meetings it cites', () => {
    const md = threadMarkdown({ title: 'Launch', turns: [{ question: 'When is the launch?', answer: 'On Friday [1].', sources: [
      { n: 1, title: 'Sprint review', startedAt: Date.UTC(2026, 11, 1), atMs: 65_000 }, { n: 2, title: 'Not cited', startedAt: 0, atMs: null }] }] })
    expect(md).toContain('# Launch')
    expect(md).toContain('## When is the launch?')
    expect(md).toContain('On Friday [1].')
    expect(md).toContain('[1] Sprint review')
    expect(md).toContain('(1:05)')
    expect(md).not.toContain('Not cited')
  })
})

describe('a long run of speech', () => {
  it('breaks into bubbles of at most 45 seconds, so each shows its time', () => {
    const lines = Array.from({ length: 20 }, (_, i) => ({ track: 'them' as const, startMs: i * 10_000, endMs: i * 10_000 + 9_500, speaker: null }))
    const b = bubbles(lines)
    expect(b.length).toBeGreaterThan(3)
    for (const x of b) expect(x.at(-1)!.startMs - x[0].startMs).toBeLessThan(45_000)
  })
})

describe('slides in the exported transcript', () => {
  it('sit before the first turn said after them', () => {
    const seg = (id: number, startMs: number, text: string) => ({ id, meetingId: 'm', track: 'them' as const, startMs, endMs: startMs + 2000, text, speaker: null })
    const md = transcriptWithSlides([seg(1, 0, 'Hello all'), seg(2, 60_000, 'Next the roadmap')], [{ image: 'Sprint slides/slide 1.png', atMs: 30_000, text: 'Q3 Roadmap' }])
    expect(md.indexOf('Hello all')).toBeLessThan(md.indexOf('slide%201.png'))
    expect(md.indexOf('slide%201.png')).toBeLessThan(md.indexOf('Next the roadmap'))
    expect(md).toContain('> Q3 Roadmap')
  })
})
