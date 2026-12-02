import { describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { explainPrompt, explainSlides, parseExplanations } from '../src/main/screen/explain'

const seg = (startMs: number, text: string) => ({ id: startMs, meetingId: 'm', track: 'me' as const, startMs, endMs: startMs + 3000, text, speaker: null })

describe('what each slide is about', () => {
  it('gives the model each slide with what was said while it was up', () => {
    const p = explainPrompt([{ file: 'a.png', atMs: 16_000, text: 'Release plan: December\nBudget: 40 lakh' }, { file: 'b.png', atMs: 120_000, text: '' }],
      [seg(20_000, 'the budget is 40 lakhs'), seg(125_000, 'GitHub projects page')], 'English')
    expect(p).toContain('shown="0:16"')
    expect(p).toContain('Release plan: December / Budget: 40 lakh')
    expect(p.indexOf('the budget is 40 lakhs')).toBeLessThan(p.indexOf('shown="2:00"'))
    expect(p).toContain('GitHub projects page')
  })
  it('reads the answer, and keeps only sensible ones', () => {
    const m = parseExplanations('{"slides":[{"n":1,"about":"The December release plan; the budget of 40 lakh was raised to 50."},{"n":9,"about":"out of range"},{"n":2,"about":"x"}]}', 2)
    expect([...m.keys()]).toEqual([1])
    const l = parseExplanations('Here you go:\n1: The December release plan, with the budget raised to 50 lakh.\n**2:** A GitHub page of open-source projects, shown while talking about tools.\n7: out of range', 2)
    expect(l.get(2)).toBe('A GitHub page of open-source projects, shown while talking about tools.')
    expect(l.size).toBe(2)
  })
  it('writes them onto the slides', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'explain-'))
    mkdirSync(join(dir, 'slides'))
    writeFileSync(join(dir, 'slides', 'index.json'), JSON.stringify({ slides: [{ file: 'a.png', atMs: 1000, text: 'Plan' }, { file: 'b.png', atMs: 9000, text: 'Done', about: 'kept as it was' }] }))
    const llm = { chat: async () => '1: The plan for December, as discussed.' }
    expect(await explainSlides({ dir, llm, segments: [seg(1500, 'here is the plan')], language: 'English' })).toBe(true)
    const j = JSON.parse(readFileSync(join(dir, 'slides', 'index.json'), 'utf8'))
    expect(j.slides.map((s: { about?: string }) => s.about)).toEqual(['The plan for December, as discussed.', 'kept as it was'])
  })
})
