import { describe, expect, it } from 'vitest'
import { analysisSchema, bestLine, notesStructure, readAnswer } from '../src/main/analysis'
import { analysisOf, liveSegments, speakersOf, talkTime } from '../src/main/localApi/shapes'
import type { Meeting, Segment } from '../src/main/store'

// the notes Gemma 4 E4B wrote for the recorded test call (docs/PROOF.md)
const NOTES = `## Q3 Pricing Proposal
- The team plan is set at **$12 per seat per month** (on screen).
- An **Enterprise** discount of **10% off** is offered for customers with more than **200 seats** (on screen).
## Launch and Contract Details
- The launch date is planned for **January 15th** (on screen).
- You will send the contract draft by Friday (on screen).
## Next steps
- **You:** Send the contract draft by Friday.
- **Them:** Get the legal team to review the security questionnaire next week.`

const seg = (id: number, track: 'me' | 'them', startMs: number, text: string, speaker: string | null = null): Segment => ({ id, meetingId: 'm', track, startMs, endMs: startMs + 3000, text, speaker })
const SEGS = [
  seg(1, 'them', 0, ' Hi Alex, shall we go through the Q3 pricing proposal?'),
  seg(2, 'me', 4000, " We're planning to launch on January fifteenth. I'll send you the contract draft by Friday."),
  seg(3, 'them', 9000, ' Single sign on is a must for our IT team.', 'Dana'),
]

describe("the notes' own shape", () => {
  it('reads each section as a topic and each next step as an action item, with owner and due date', () => {
    const s = notesStructure(NOTES)
    expect(s.topics.map((t) => t.topic)).toEqual(['Q3 Pricing Proposal', 'Launch and Contract Details'])
    expect(s.topics[0].context).toBe('The team plan is set at $12 per seat per month.')
    expect(s.actions).toEqual([
      { title: 'Send the contract draft', owner: 'You', due: 'Friday' },
      { title: 'Get the legal team to review the security questionnaire next week', owner: 'Them', due: null },
    ])
  })
})

describe("the model's answer", () => {
  it('is held to a schema with at least one key topic', () => {
    expect(analysisSchema.properties.keyTopics.minItems).toBe(1)
    expect(analysisSchema.required).toContain('actionItems')
  })
  it('ties each item to the transcript line that says it', () => {
    const a = readAnswer(JSON.stringify({ executiveSummary: 'Pricing and launch.', keyTopics: [{ topic: 'Launch', importance: 12, context: 'January 15' }],
      decisions: ['Launch on January fifteenth'], risks: [], openQuestions: [], actionItems: [{ title: 'Send the contract draft', owner: 'You', due: 'Friday', priority: 'urgent' }] }), SEGS, 'm')!
    expect(a.keyTopics[0].importance).toBe(10)
    expect(a.decisions[0].evidence).toMatchObject({ segmentId: '2', timestamp: 4 })
    expect(a.actionItems[0]).toMatchObject({ id: 'm:task:1', priority: 'medium', evidence: { segmentId: '2' } })
  })
  it('is refused when it is not JSON or has no summary', () => {
    expect(readAnswer('not json', SEGS, 'm')).toBeNull()
    expect(readAnswer('{"executiveSummary":""}', SEGS, 'm')).toBeNull()
  })
  it('finds no line when too few words match', () => {
    expect(bestLine('Quarterly revenue forecast', SEGS)).toBeNull()
  })
})

describe('the Spreix shapes', () => {
  const m = { id: 'm', title: 'Q3 pricing', startedAt: Date.UTC(2026, 10, 30, 9), endedAt: Date.UTC(2026, 10, 30, 9, 1), attendees: [], app: null, state: 'done', language: 'english' } as unknown as Meeting
  it('gives a speaker per voice: you, each name the call app showed, and Them', () => {
    const sp = speakersOf('m', SEGS, 'Alex')
    expect(sp.speakers.map((s) => s.inferredName)).toEqual(['Them', 'Alex', 'Dana'])
    expect(talkTime(SEGS, sp).speakers.map((s) => s.percent)).toEqual([33, 33, 33])
  })
  it('builds the analysis the recording page reads, with highlights carrying their evidence', () => {
    const a = analysisOf(m, { mine: '', enhanced: NOTES, edited: false }, SEGS, { version: 2, createdAt: 'x', notesHash: 'h', data: {
      executiveSummary: 'S', keyTopics: [{ topic: 'T', importance: 5, context: 'C' }], decisions: [{ text: 'D', evidence: { segmentId: '2', timestamp: 4, quote: 'q' } }], risks: [], openQuestions: [],
      actionItems: [{ id: 'm:task:1', title: 'Send', owner: 'You', due: 'Friday', priority: 'high', evidence: null }] } }, 'Alex', 'completed')
    expect(a.status).toBe('completed')
    expect(a.summary).toMatchObject({ executiveSummary: 'S' })
    expect(a.transcript.segments[0]).toMatchObject({ id: '1', startTime: 0, endTime: 3, text: 'Hi Alex, shall we go through the Q3 pricing proposal?' })
    expect(a.highlights[0]).toMatchObject({ type: 'decision', content: 'D', timestamp: 4, evidenceRefs: [{ segmentId: '2', quote: 'q' }] })
    expect(a.tasks[0]).toMatchObject({ title: 'Send', ownerName: 'You', dueDateRaw: 'Friday', priority: 'high', status: 'pending' })
  })
  it('falls back to the notes for a summary while the analysis is being written', () => {
    expect(analysisOf(m, { mine: '', enhanced: NOTES, edited: false }, SEGS, null, 'Alex', 'processing').summary?.executiveSummary).toContain('Q3 Pricing Proposal')
  })
  it('gives the live feed with speaker names, in seconds', () => {
    expect(liveSegments(m, SEGS, 'Alex')[2]).toMatchObject({ speakerName: 'Dana', startTime: 9, isFinal: true })
  })
})
