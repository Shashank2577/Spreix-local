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

/**
 * The same family's bigger models hear the English inside a Hindi sentence far better: on an M1 Pro the small one wrote
 * "back end team ne aiti ready... fronchant", "agle print", "loan check list"; Apex (a fine-tune of whisper
 * large-v3-turbo) "front end", "sprint", "launch check list"; Prime (of large-v3) also "Backend", "Client", "frontend".
 * They took 1.9 s and 2.5 s for an 8 s sentence there, the small one 0.2 s. Too slow without Apple's graphics, so they
 * are for Apple-silicon Macs with the memory for them; everything else keeps the small one.
 */
export const HINGLISH_APEX = {
  url: 'https://huggingface.co/Marquestra/Whisper-Hindi2Hinglish-Apex-GGML/resolve/d1de3ff618856e5675c47d3158ca820506fb4d9e/ggml-apex-hinglish-q5_0.bin',
  name: 'ggml-hinglish-apex-q5_0.bin', size: 574_041_195,
  sha256: '9d877151b15cec1feb9110cfbc0a3162cf377bcc0ab1935174226f461cf60f13',
} as const
export const HINGLISH_PRIME = {
  url: 'https://huggingface.co/curiophile/whisper-hindi2hinglish-ggml/resolve/ea0d52c8fe269d87ae03e0f5a4cbd0b5673b35e2/ggml-hindi2hinglish-prime.bin',
  name: 'ggml-hinglish-prime-q5.bin', size: 1_177_039_883,
  sha256: '60bb800a35c1df7400020ed2e13981027b2c6caff71a318f321f6108838f0bad',
} as const
export type HinglishFile = { url: string; name: string; size: number; sha256: string }

/** the Hinglish models this computer uses, best first; the last is the small one every computer can run */
export function hinglishModels(c: { platform: string; arch: string; memoryGb: number }): HinglishFile[] {
  const mac = c.platform === 'darwin' && c.arch === 'arm64'
  return [...(mac && c.memoryGb >= 24 ? [HINGLISH_PRIME] : mac && c.memoryGb >= 12 ? [HINGLISH_APEX] : []), HINGLISH]
}

/**
 * The Hinglish model writes Roman letters; now and then a line starts with a stray letter of another alphabet
 * ("иUnderstand", "киGood", "三Bahut"). Letters that are neither Latin nor Devanagari go, and so do the glued-on bits
 * whisper adds in front of a word ("porqueWant", "éfor"), and a doubled "the the".
 */
export const hinglishTidy = (text: string): string => text
  .replace(/(?![\p{Script=Latin}\p{Script=Devanagari}])\p{L}/gu, '')
  // a word of another language glued in front of the real one ("porqueWant"): three or more small letters, then a capital
  .replace(/(?<!\p{L})\p{Ll}{3,}(?=\p{Lu}\p{Ll})/gu, '')
  // one accented letter stuck to the front of an English word ("éfor")
  .replace(/(?<!\p{L})[\u00C0-\u024F](?=[a-z]{2,})/gu, '')
  // "the the" said once
  .replace(/(?<!\p{L})(the)(?:\s+the)+(?!\p{L})/giu, '$1')
  .replace(/ {2,}/g, ' ').trimStart()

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

export function createHinglishModel(d: { dir: string; fetchFn?: typeof fetch; models?: HinglishFile[] }) {
  const models = d.models?.length ? d.models : [HINGLISH]
  const file = (m: HinglishFile) => join(d.dir, 'asr', m.name)
  const has = (m: HinglishFile) => existsSync(file(m)) && statSync(file(m)).size === m.size
  let downloading: Promise<boolean> | null = null
  /** a model is on disk (the best one, or the small one while the best is on its way) */
  const ready = () => models.some(has)
  async function get(m: HinglishFile) {
    if (has(m)) return
    const path = file(m)
    console.info('ASR', `downloading ${m.name} (${Math.round(m.size / 1e6)} MB) for Hindi and English mixed`)
    const res = await (d.fetchFn ?? fetch)(m.url)
    if (!res.ok || !res.body) throw new Error(String(res.status))
    await pipeline(Readable.fromWeb(res.body as never), createWriteStream(`${path}.part`))
    if ((await sha256(`${path}.part`)) !== m.sha256) { rmSync(`${path}.part`, { force: true }); throw new Error('it did not match its checksum') }
    renameSync(`${path}.part`, path)
    console.info('ASR', `the Hinglish model ${m.name} is ready`)
  }
  /** the small model first (seconds), so Hinglish works at once; then this computer's best one. True when any is there. */
  function download(): Promise<boolean> {
    if (has(models[0])) return Promise.resolve(true)
    downloading ??= (async () => {
      try {
        mkdirSync(join(d.dir, 'asr'), { recursive: true })
        for (const m of [...models].reverse()) await get(m)
        return true
      } catch (e) { console.warn('ASR the Hinglish model did not download:', e instanceof Error ? e.message : e); return ready() } finally { downloading = null }
    })()
    return ready() ? Promise.resolve(true) : downloading
  }
  return { get path() { return file(models.find(has) ?? models[models.length - 1]) }, ready, download }
}
export type HinglishModel = ReturnType<typeof createHinglishModel>
