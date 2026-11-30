import { describe, expect, it } from 'vitest'
import { deflateRawSync } from 'node:zlib'
import { difference, greyThumb, keeper, slidesForNotes } from '../src/main/screen/capture'
import { bgraToRgb, slideText, zipMember } from '../src/main/screen/mirage'
import { pieces, speakable, wav } from '../src/main/voice'
import { enhancePrompt } from '../src/main/notes/enhance'

const frame = (v: number, w = 8, h = 8) => Buffer.alloc(w * h * 4, v)

describe('keeping slides', () => {
  it('keeps a view once it has settled, and not again until it changes', () => {
    const keep = keeper()
    const a = greyThumb(frame(20), 8, 8), b = greyThumb(frame(200), 8, 8)
    expect(keep(a)).toBe(false) // first look: nothing to compare with yet
    expect(keep(a)).toBe(true)  // the same twice: settled, and new
    expect(keep(a)).toBe(false) // nothing changed
    expect(keep(b)).toBe(false) // changing: wait for it to settle
    expect(keep(b)).toBe(true)
  })
  it('measures the share of the screen that changed', () => {
    expect(difference(greyThumb(frame(0), 8, 8), greyThumb(frame(255), 8, 8))).toBe(1)
    expect(difference(greyThumb(frame(100), 8, 8), greyThumb(frame(110), 8, 8))).toBe(0)
  })
  it('sees a few lines of dark text appear on a white slide', () => {
    const w = 1280, h = 720
    const blank = Buffer.alloc(w * h * 4, 255), slide = Buffer.from(blank)
    // three lines of "text": 3 px strokes every 9 px, over 600 × 40 px each
    for (const top of [200, 300, 400]) for (let y = top; y < top + 40; y++) for (let x = 100; x < 700; x++) if (x % 9 < 3) slide.fill(20, (y * w + x) * 4, (y * w + x) * 4 + 3)
    const keep = keeper()
    keep(greyThumb(blank, w, h)); expect(keep(greyThumb(blank, w, h))).toBe(true)
    expect(keep(greyThumb(slide, w, h))).toBe(false)
    expect(keep(greyThumb(slide, w, h))).toBe(true)
  })
  it('gives the notes each slide once, with when it was shown', () => {
    expect(slidesForNotes([{ file: 'a', atMs: 65_000, text: 'Q3 Pricing\nTeam plan: $12' }, { file: 'b', atMs: 70_000, text: 'Q3 Pricing\nTeam plan: $12' }, { file: 'c', atMs: 3_725_000, text: 'Launch' }, { file: 'd', atMs: 1, text: '' }]))
      .toBe('[1:05] Q3 Pricing / Team plan: $12\n[1:02:05] Launch')
  })
  it('puts the screen after the transcript in the notes prompt, so what was read ahead still holds', () => {
    const p = enhancePrompt({ title: 'T', attendees: [], mine: '', transcript: 'You: hi', language: 'English', slides: '[0:05] Q3 Pricing' })
    expect(p.indexOf('</transcript>')).toBeLessThan(p.indexOf('<screen>'))
    expect(p).toContain('<screen>\n[0:05] Q3 Pricing\n</screen>')
    expect(enhancePrompt({ title: 'T', attendees: [], mine: '', transcript: 'You: hi', language: 'English' })).not.toContain('<screen>')
  })
})

describe('Mirage', () => {
  it('reads its library out of the runtime wheel (a zip), stored or deflated', () => {
    const data = Buffer.from('ELF library bytes '.repeat(50))
    const deflated = deflateRawSync(data)
    const name = Buffer.from('cactus/libcactus.so')
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(deflated.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26)
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(deflated.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(name.length, 28); central.writeUInt32LE(0, 42)
    const dirAt = 30 + name.length + deflated.length
    const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(dirAt, 16)
    const zip = Buffer.concat([local, name, deflated, central, name, end])
    expect(zipMember(zip, 'cactus/libcactus.so').equals(data)).toBe(true)
    expect(() => zipMember(zip, 'cactus/other.so')).toThrow(/not in the archive/)
  })
  it("turns Electron's BGRA into RGB", () => {
    expect([...bgraToRgb(Buffer.from([1, 2, 3, 255]), 1, 1)]).toEqual([3, 2, 1])
  })
  it("reads a slide's lines top to bottom, left to right, without the unsure ones", () => {
    expect(slideText({ text: [
      { string: 'Launch: Jan 15', bbox: [50, 500, 400, 560], score: 0.7 },
      { string: 'Q3 Pricing', bbox: [50, 100, 500, 200], score: 0.6 },
      { string: '$12 per seat', bbox: [400, 305, 600, 360], score: 0.5 },
      { string: 'Team plan:', bbox: [50, 300, 380, 360], score: 0.5 },
      { string: 'smudge', bbox: [0, 0, 5, 5], score: 0.05 },
    ] })).toBe('Q3 Pricing\nTeam plan:\n$12 per seat\nLaunch: Jan 15')
  })
})

describe('reading aloud', () => {
  it('says Markdown as sentences, without its symbols', () => {
    expect(speakable('## Pricing\n- **Team plan:** $12 per seat\n- See [the doc](https://x.y)\n```\ncode\n```')).toBe('Pricing. Team plan: $12 per seat. See the doc.')
  })
  it('cuts long text at sentence ends', () => {
    const text = 'One sentence here. '.repeat(40)
    const p = pieces(text, 100)
    expect(p.every((x) => x.length <= 100)).toBe(true)
    expect(p.join(' ').replace(/\s+/g, ' ')).toBe(text.trim())
  })
  it('writes a WAV the player can play', () => {
    const w = wav(new Float32Array([0, 1, -1]), 24000)
    expect(w.subarray(0, 4).toString()).toBe('RIFF')
    expect(w.readUInt32LE(24)).toBe(24000)
    expect(w.readInt16LE(46)).toBe(32767)
    expect(w.readInt16LE(48)).toBe(-32767)
  })
})
