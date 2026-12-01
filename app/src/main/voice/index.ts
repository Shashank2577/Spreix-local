import { ipcMain, type BrowserWindow } from 'electron'
import { join } from 'node:path'
import { loadSettings, updateSettings } from '../settings'
import { isFake } from '../paths'
import type { VoiceState } from '../../shared/types'

/**
 * Reading aloud: Kokoro-82M (Apache 2.0), an 82-million-parameter voice that runs on the processor about as fast as
 * it speaks. The model (about 90 MB) is downloaded the first time something is read, pinned to one revision, and kept
 * in the models folder; nothing is sent anywhere. Notes and answers are read in the voice picked in Settings.
 */

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX'
const REVISION = '1939ad2a8e416c0acfeecc08a694d14ef25f2231'
export const VOICES: Array<{ id: string; name: string }> = [
  { id: 'af_heart', name: 'Heart' }, { id: 'af_bella', name: 'Bella' }, { id: 'af_nicole', name: 'Nicole' }, { id: 'af_sarah', name: 'Sarah' },
  { id: 'am_michael', name: 'Michael' }, { id: 'am_fenrir', name: 'Fenrir' }, { id: 'bf_emma', name: 'Emma (British)' }, { id: 'bm_george', name: 'George (British)' },
]
const MAX_CHARS = 20_000

/** Markdown to what is worth saying: headings and bullets as sentences, no symbols, no links' addresses */
export function speakable(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s*(.+)$/gm, (_m, h: string) => `${h.trim().replace(/[.:]$/, '')}.`)
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/(\*\*|__|\*|_|`|~~)/g, '')
    .replace(/[ \t]+/g, ' ')
    .split('\n').map((l) => l.trim()).filter(Boolean)
    .map((l) => (/[.!?:;…]$/.test(l) ? l : `${l}.`)).join(' ')
    .slice(0, MAX_CHARS)
}

/** pieces of at most ~max characters, cut at sentence ends: the model reads about 500 tokens at a time */
export function pieces(text: string, max = 400): string[] {
  const sentences = text.match(/[^.!?…]+[.!?…]+["')\]]*\s*|[^.!?…]+$/g) ?? [text]
  const out: string[] = []
  let cur = ''
  for (const s of sentences) {
    if (cur && (cur + s).length > max) { out.push(cur.trim()); cur = '' }
    if (s.length > max) { for (let i = 0; i < s.length; i += max) out.push(s.slice(i, i + max).trim()); continue }
    cur += s
  }
  if (cur.trim()) out.push(cur.trim())
  return out.filter(Boolean)
}

/** 16-bit mono WAV */
export function wav(samples: Float32Array, rate: number): Buffer {
  const b = Buffer.alloc(44 + samples.length * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12)
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28)
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40)
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2)
  return b
}

type Tts = { generate(text: string, o: { voice: string; speed?: number }): Promise<{ audio: Float32Array; sampling_rate: number }> }

export function hookVoice(d: { settingsFile: string; modelsDir: string; window: () => BrowserWindow | undefined }) {
  const cfg = () => { const v = loadSettings(d.settingsFile).voice ?? {}; return { voice: VOICES.some((x) => x.id === v.voice) ? v.voice! : VOICES[0].id, speed: Math.min(1.5, Math.max(0.7, v.speed ?? 1)) } }
  let tts: Tts | null = null
  let loading: Promise<Tts> | null = null
  let downloading = false
  let progress = 0
  let error: string | null = null
  let speaking: string | null = null
  const state = (): VoiceState => ({ ready: !!tts, downloading, progress, ...cfg(), voices: VOICES, error, speaking })
  const send = () => { const w = d.window(); if (w && !w.isDestroyed()) w.webContents.send('voice:state', state()) }

  const load = (): Promise<Tts> => {
    if (tts) return Promise.resolve(tts)
    loading ??= (async () => {
      downloading = true; progress = 0; error = null; send()
      const tr = await import('@huggingface/transformers')
      const env = (tr as unknown as { env?: { cacheDir: string; allowLocalModels: boolean } }).env ?? (tr as unknown as { default: { env: { cacheDir: string; allowLocalModels: boolean } } }).default.env
      env.cacheDir = join(d.modelsDir, 'voice')
      const { KokoroTTS } = await import('kokoro-js')
      const files = new Map<string, number>()
      const model = await KokoroTTS.from_pretrained(MODEL, { dtype: 'q8', device: 'cpu', revision: REVISION, cache_dir: join(d.modelsDir, 'voice'),
        progress_callback: (p: { status: string; file?: string; progress?: number }) => {
          if (p.status === 'progress' && p.file) { files.set(p.file, (p.progress ?? 0) / 100); progress = Math.min(0.99, [...files.values()].reduce((a, b) => a + b, 0) / Math.max(files.size, 4)); send() }
        } } as never) as unknown as Tts
      tts = model
      downloading = false; progress = 1; send()
      return model
    })().catch((e) => { downloading = false; error = (e as Error).message; send(); throw e }).finally(() => { loading = null })
    return loading
  }

  async function speak(text: string): Promise<Buffer> {
    const say = speakable(text)
    if (!say) throw new Error('nothing to read')
    if (isFake()) return wav(new Float32Array(2400), 24000)
    const m = await load()
    const { voice, speed } = cfg()
    const parts: Float32Array[] = []
    let rate = 24000
    for (const p of pieces(say)) {
      const out = await m.generate(p, { voice, speed })
      rate = out.sampling_rate
      parts.push(out.audio, new Float32Array(Math.round(rate * 0.18)))
    }
    const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0))
    let o = 0
    for (const p of parts) { all.set(p, o); o += p.length }
    return wav(all, rate)
  }

  ipcMain.handle('voice:get', state)
  ipcMain.handle('voice:set', (_e, patch: unknown) => {
    const p = (patch && typeof patch === 'object' ? patch : {}) as Record<string, unknown>
    const next = { ...(loadSettings(d.settingsFile).voice ?? {}) }
    if (typeof p.voice === 'string' && VOICES.some((v) => v.id === p.voice)) next.voice = p.voice
    if (typeof p.speed === 'number' && Number.isFinite(p.speed)) next.speed = Math.min(1.5, Math.max(0.7, p.speed))
    updateSettings(d.settingsFile, { voice: next })
    send()
    return state()
  })
  ipcMain.handle('voice:speak', async (_e, text: unknown) => {
    if (typeof text !== 'string' || !text.trim()) return { error: 'empty' }
    speaking = text.slice(0, 80); send()
    try {
      const t0 = performance.now()
      const out = await speak(text)
      console.info('VOICE', `read ${text.length} characters in ${((performance.now() - t0) / 1000).toFixed(1)} s`)
      return { wav: new Uint8Array(out) }
    } catch (e) {
      console.error('VOICE: reading aloud failed', e)
      error = (e as Error).message
      return { error: error }
    } finally { speaking = null; send() }
  })
  return { speak, state }
}
