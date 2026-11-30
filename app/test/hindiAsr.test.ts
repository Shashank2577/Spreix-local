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
