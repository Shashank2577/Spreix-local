import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

/**
 * Hinglish: Hindi and English mixed in one sentence, written the way people type it ("mainne contract draft bhej diya").
 * Whisper-Hindi2Hinglish-Swift (Oriserve, Apache-2.0; a fine-tune of whisper base, 60 MB as ggml q5_1) writes Hindi in
 * Roman letters and leaves English as it is. whisper-server runs it like any other whisper model. On real Hindi speech
 * it read 12 s in about a second on a processor alone. It downloads when the Settings switch is turned on (or at the
 * first meeting after), pinned and checked by its sha256.
 */
export const HINGLISH = {
  url: 'https://huggingface.co/rohitag13/whisper-hindi2hinglish-swift-GGUF/resolve/c630ccae346b7d84a809c9f758b72b2825d14aae/ggml-hinglish-swift-q5_1.bin',
  name: 'ggml-hinglish-swift-q5_1.bin', size: 59_707_625,
  sha256: '30ba7b988bb0f7b3e3abc4b8aca1a5028cf56060d2142233d240c10f3d5b070a',
} as const

const words = (s: string) => s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? []

/**
 * Which reading of a chunk to keep in Hinglish mode. The first (Parakeet's, or whisper's) is the better one for plain
 * English; where Hindi was spoken it is nonsense and shares few words with the Hinglish model's. So: mostly the same
 * words, the first reading stays; otherwise the Hinglish one.
 */
export function prefersHinglish(first: string, hinglish: string): boolean {
  const a = words(first), b = words(hinglish)
  if (!b.length) return false
  if (!a.length) return true
  // Devanagari (or any other script) in the first reading: Hinglish is wanted in Roman letters
  if (/[^\u0000-ɏ]/.test(a.join(''))) return true
  const have = new Set(b)
  const shared = a.filter((w) => have.has(w)).length
  return shared / Math.max(a.length, b.length) < 0.75
}

const sha256 = (file: string) => new Promise<string>((resolve, reject) => {
  const h = createHash('sha256')
  createReadStream(file).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject)
})

export function createHinglishModel(d: { dir: string; fetchFn?: typeof fetch }) {
  const path = join(d.dir, 'asr', HINGLISH.name)
  let downloading: Promise<boolean> | null = null
  const ready = () => existsSync(path) && statSync(path).size === HINGLISH.size
  function download(): Promise<boolean> {
    if (ready()) return Promise.resolve(true)
    downloading ??= (async () => {
      try {
        mkdirSync(join(d.dir, 'asr'), { recursive: true })
        console.info('ASR', `downloading ${HINGLISH.name} (60 MB) for Hindi and English mixed`)
        const res = await (d.fetchFn ?? fetch)(HINGLISH.url)
        if (!res.ok || !res.body) throw new Error(String(res.status))
        await pipeline(Readable.fromWeb(res.body as never), createWriteStream(`${path}.part`))
        if ((await sha256(`${path}.part`)) !== HINGLISH.sha256) { rmSync(`${path}.part`, { force: true }); throw new Error('it did not match its checksum') }
        renameSync(`${path}.part`, path)
        console.info('ASR', 'the Hinglish model is ready')
        return true
      } catch (e) { console.warn('ASR the Hinglish model did not download:', e instanceof Error ? e.message : e); return false } finally { downloading = null }
    })()
    return downloading
  }
  return { path, ready, download }
}
export type HinglishModel = ReturnType<typeof createHinglishModel>
