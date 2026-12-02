import { describe, expect, it, vi } from 'vitest'
import { asrText, readsHindi } from '../src/main/asr/qwen'
import { createTranscriber } from '../src/main/asr/transcribe'

describe('Hindi with Qwen3-ASR', () => {
  it("reads the model's answer without its language lead", () => {
    expect(asrText('language Hindi<asr_text>नमस्ते, कैसे हैं आप?')).toBe('नमस्ते, कैसे हैं आप?')
    expect(asrText('सीधा जवाब')).toBe('सीधा जवाब')
  })
  it('takes Hindi, and Urdu (how whisper often hears spoken Hindi), but not other languages', () => {
    for (const l of ['hindi', 'hi', 'Urdu', 'ur']) expect(readsHindi(l)).toBe(true)
    for (const l of ['english', 'en', 'marathi', undefined]) expect(readsHindi(l)).toBe(false)
  })
  it('reads a chunk whisper heard in Hindi again with the Hindi model, and keeps whisper for English', async () => {
    let language = 'hindi'
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ detected_language: language, detected_language_probability: 0.95,
      segments: [{ start: 0, end: 2, text: ' whisper words' }] })))
    const read = vi.fn(async () => 'हिंदी में बात')
    const t = createTranscriber({ url: async () => 'http://x', fetchFn: fetchFn as unknown as typeof fetch, hindi: { read, ready: () => true, fetch: () => {} } })
    const chunk = { track: 'them' as const, startMs: 1000, samples: new Float32Array(16000 * 2) }
    expect((await t(chunk)).map((l) => l.text)).toEqual(['हिंदी में बात'])
    language = 'english'
    const t2 = createTranscriber({ url: async () => 'http://x', fetchFn: fetchFn as unknown as typeof fetch, hindi: { read, ready: () => true, fetch: () => {} } })
    expect((await t2(chunk)).map((l) => l.text)).toEqual(['whisper words'])
    expect(read).toHaveBeenCalledTimes(1)
  })
  it('fetches the model the first time Hindi is heard and keeps whisper meanwhile', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ detected_language: 'hindi', detected_language_probability: 0.95, segments: [{ start: 0, end: 2, text: ' पहले' }] })))
    const get = vi.fn()
    const t = createTranscriber({ url: async () => 'http://x', fetchFn: fetchFn as unknown as typeof fetch, hindi: { read: vi.fn(), ready: () => false, fetch: get } })
    expect((await t({ track: 'me', startMs: 0, samples: new Float32Array(32000) })).map((l) => l.text)).toEqual(['पहले'])
    expect(get).toHaveBeenCalled()
  })
})

import { slideLines } from '../src/main/screen/ocr'
describe("a slide's text", () => {
  it('keeps Hindi and English lines, without bullets read as marks, blanks or repeats', () => {
    expect(slideLines('Q3 Pricing — तीसरी तिमाही\n» Team plan: $12 per seat\n« एंटरप्राइज़ ग्राहकों को 10% छूट\n\n|\n» Team plan: $12 per seat\n'))
      .toBe('Q3 Pricing — तीसरी तिमाही\nTeam plan: $12 per seat\nएंटरप्राइज़ ग्राहकों को 10% छूट')
  })
})

describe('a track taken to be in the computer\'s language', () => {
  const tokens = (text: string, logprob: number) => text.split(' ').map((w, i) => ({ text: `▁${w}`, start: i * 0.4, end: i * 0.4 + 0.3, logprob }))
  const chunk = { track: 'them' as const, startMs: 0, samples: new Float32Array(16000 * 6), clearMs: 5000 }
  it('is read by Parakeet from the first chunk, without asking whisper for the language', async () => {
    const whisper = vi.fn(async () => new Response(JSON.stringify({ segments: [] })))
    const parakeet = vi.fn(async () => new Response(JSON.stringify({ tokens: tokens('we agreed on the price for the team plan today', -0.05) })))
    const t = createTranscriber({ url: async () => 'http://w', fetchFn: ((u: string) => (String(u).startsWith('http://p') ? parakeet() : whisper())) as unknown as typeof fetch,
      parakeet: { url: async () => 'http://p', assume: 'english' } })
    expect((await t(chunk)).map((l) => l.text).join(' ')).toContain('we agreed on the price')
    expect(whisper).not.toHaveBeenCalled()
  })
  it('goes to whisper, then the Hindi model, when Parakeet reads it like a language it does not know', async () => {
    const whisper = vi.fn(async () => new Response(JSON.stringify({ detected_language: 'hindi', detected_language_probability: 0.97, segments: [{ start: 0, end: 5, text: ' व्हिस्पर' }] })))
    const parakeet = vi.fn(async () => new Response(JSON.stringify({ tokens: tokens('ab ka', -1.4) })))
    const read = vi.fn(async () => 'आज हम कीमत पर बात करेंगे')
    const t = createTranscriber({ url: async () => 'http://w', fetchFn: ((u: string) => (String(u).startsWith('http://p') ? parakeet() : whisper())) as unknown as typeof fetch,
      parakeet: { url: async () => 'http://p', assume: 'english' }, hindi: { read, ready: () => true, fetch: () => {} } })
    expect((await t(chunk)).map((l) => l.text)).toEqual(['आज हम कीमत पर बात करेंगे'])
    expect(whisper).toHaveBeenCalled()
  })
})

describe('Hindi and English mixed in one sentence (Settings)', () => {
  const whisper = () => vi.fn(async () => new Response(JSON.stringify({ detected_language: 'english', detected_language_probability: 0.95, segments: [{ start: 0, end: 2, text: ' actually screen recording kar rahv' }] })))
  const chunk = { track: 'me' as const, startMs: 0, samples: new Float32Array(32000) }
  it('keeps the Hindi model\'s reading where it wrote Hindi, though the first reading called it English', async () => {
    const t = createTranscriber({ url: async () => 'http://x', fetchFn: whisper() as unknown as typeof fetch, hindi: { always: () => true, read: async () => ({ text: 'actually screen recording कर रहा हूँ' }), ready: () => true, fetch: () => {} } })
    expect((await t(chunk)).map((l) => l.text)).toEqual(['actually screen recording कर रहा हूँ'])
  })
  it('keeps the first reading of a line the Hindi model also read as English', async () => {
    const t = createTranscriber({ url: async () => 'http://x', fetchFn: whisper() as unknown as typeof fetch, hindi: { always: () => true, read: async () => ({ text: 'Actually we are recording the screen.' }), ready: () => true, fetch: () => {} } })
    expect((await t(chunk)).map((l) => l.text)).toEqual(['actually screen recording kar rahv'])
  })
})

import { prefersHinglish } from '../src/main/asr/hinglish'
describe('Hinglish mode: which reading of a chunk is kept', () => {
  it('keeps the first reading of plain English', () => {
    expect(prefersHinglish("Hi Alex, thanks for making time today. Shall we go through the Q3 pricing proposal?", 'High Alex, thanks for making time today. Shall we go through the q 3 pricing proposal.')).toBe(false)
  })
  it('takes the Hinglish reading where Hindi was spoken', () => {
    expect(prefersHinglish('But uh, yeah, actually screen recording kar rahv. Yeah yeah. The screen recording nah', 'but yeah actually screen recording kar raha hoon, haan haan, screen recording nahi ho rahi')).toBe(true)
    expect(prefersHinglish('आर्म्ड वार्सस ने कहा मैंने अपनी बहन को खो दिया', 'aarm varsha ne kaha mainne apni bahan ko kho diya')).toBe(true)
    expect(prefersHinglish('anything', '')).toBe(false)
  })
  it('reads a chunk again with the Hinglish model and uses its lines', async () => {
    const first = vi.fn(async () => new Response(JSON.stringify({ detected_language: 'english', detected_language_probability: 0.9, segments: [{ start: 0, end: 2, text: ' actually screen recording kar rahv' }] })))
    const mixed = vi.fn(async () => new Response(JSON.stringify({ segments: [{ start: 0, end: 2, text: ' actually screen recording kar raha hoon, theek hai na' }] })))
    const t = createTranscriber({ url: async () => 'http://w', fetchFn: ((u: string) => (String(u).startsWith('http://h') ? mixed() : first())) as unknown as typeof fetch,
      hinglish: { on: () => true, ready: () => true, fetch: () => {}, target: { url: async () => 'http://h' } } })
    expect((await t({ track: 'me', startMs: 0, samples: new Float32Array(32000) })).map((l) => l.text)).toEqual(['actually screen recording kar raha hoon, theek hai na'])
  })
})

import { hinglishModels, HINGLISH, HINGLISH_APEX, HINGLISH_PRIME } from '../src/main/asr/hinglish'
describe('what a real Mac showed', () => {
  it('a slide keeps its lines and loses the browser toolbar read as letters, "+" bullets and a window edge', () => {
    expect(slideLines('Release plan: December\n+ Backend API ready by Friday\n+ Budget: 40 lakh rupees this quarter\n+ Launch checklist review on Monday [J\nडिज़ाइन रिव्यू कल तक साझा होगा\n: 1800 ७ (६0९ 8 x © OQ s W\nRevenue 40% up\n» Next steps'))
      .toBe('Release plan: December\nBackend API ready by Friday\nBudget: 40 lakh rupees this quarter\nLaunch checklist review on Monday\nडिज़ाइन रिव्यू कल तक साझा होगा\nRevenue 40% up\nNext steps')
  })
  it('a picture read as both alphabets goes; a real mixed line stays', () => {
    expect(slideLines('im TI " लुगालात भी 5 she x TE\nश्र छि0छ 008. (3६९ 8x0 6H00+Q s घन\nQ3 रोडमैप: API launch in March')).toBe('Q3 रोडमैप: API launch in March')
  })
  it('the bigger Hinglish models are for Apple-silicon Macs with the memory', () => {
    expect(hinglishModels({ platform: 'darwin', arch: 'arm64', memoryGb: 32 })).toEqual([HINGLISH_PRIME, HINGLISH])
    expect(hinglishModels({ platform: 'darwin', arch: 'arm64', memoryGb: 16 })).toEqual([HINGLISH_APEX, HINGLISH])
    expect(hinglishModels({ platform: 'darwin', arch: 'arm64', memoryGb: 8 })).toEqual([HINGLISH])
    expect(hinglishModels({ platform: 'win32', arch: 'x64', memoryGb: 64 })).toEqual([HINGLISH])
  })
})

import { hinglishTidy } from '../src/main/asr/hinglish'
describe('a stray letter of another alphabet at the start of a Hinglish line', () => {
  it('goes; Latin and Devanagari stay', () => {
    expect(hinglishTidy('иUnderstand that even if vendors')).toBe('Understand that even if vendors')
    expect(hinglishTidy('киGood. On hiring, we have 2 roles')).toBe('Good. On hiring, we have 2 roles')
    expect(hinglishTidy('Thik hai, café मीटिंग 40%')).toBe('Thik hai, café मीटिंग 40%')
    expect(hinglishTidy('三Bahut accha')).toBe('Bahut accha')
    expect(hinglishTidy('porqueWant to ship it')).toBe('Want to ship it')
    expect(hinglishTidy('éfor the demo')).toBe('for the demo')
    expect(hinglishTidy('the the API is ready')).toBe('the API is ready')
    expect(hinglishTidy('iPhone aur macOS par')).toBe('iPhone aur macOS par')
  })
  it('lines of only "the" go; sentences with it stay', async () => {
    const { isTheJunk } = await import('../src/main/asr/hallucination')
    for (const x of ['the', 'The.', 'the show', 'the onion the']) expect(isTheJunk(x)).toBe(true)
    for (const x of ['the API', 'show me', 'the show starts at 5 pm']) expect(isTheJunk(x)).toBe(false)
  })
})
