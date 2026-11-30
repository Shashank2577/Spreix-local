import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { ensureFile } from '../downloader'

/**
 * Cactus Mirage (Apache 2.0, 22 MB): one small vision model that tells what is on a screenshot (a slide, a document, a
 * shared app) and reads its text, in about two seconds on a laptop's processor. Its engine is Cactus's own library,
 * libcactus, called directly (koffi): the same file the cactus-compute Python package loads, taken from Cactus's
 * runtime wheel for this computer. Both downloads are pinned to a revision and checked against their SHA-256.
 */

const ENGINE = { version: '4.2.2', revision: '7a7cdaecce37d83bea9060a1b8be81daba02c00c' }
const WHEELS: Record<string, { tag: string; sha256: string; bytes: number }> = {
  'darwin-arm64': { tag: 'macosx_11_0_arm64', sha256: '093fc9d88ca1794d10a6e8e50435d013e2e18c25be571bdbda3da822a886c5a2', bytes: 824396 },
  'linux-x64': { tag: 'manylinux2014_x86_64', sha256: 'b4dd0d35c755825046cb35590f340d55acdae2b1521dccc571349049446a5944', bytes: 977019 },
  'linux-arm64': { tag: 'manylinux2014_aarch64', sha256: '835f97473f618e9c78d0453c71bada103aa67cdae5f7b12b425414cf8e8bed7d', bytes: 937998 },
  'win32-x64': { tag: 'win_amd64', sha256: 'cedadc582783275ca081971b3d83881bb4636d6e22e6c6311d4f37172f5ff4e2', bytes: 980129 },
  'win32-arm64': { tag: 'win_arm64', sha256: '5d5dbb545690ca4860c9c682ceb5c13b91172f0d004a9455db483d79a22f8e92', bytes: 890974 },
}
const WEIGHTS = {
  url: 'https://huggingface.co/Cactus-Compute/mirage/resolve/76c1e9e53381aca8fc3843c636216c96ff220122/mirage.cact',
  sha256: '4249a0f7515272ff76b9414bec17d7e7daf84b15b66c7fb4f17fce1e66f9f237', bytes: 21611043,
}

export const mirageSupported = (platform = process.platform, arch = process.arch): boolean => `${platform}-${arch}` in WHEELS
const libName = (platform: string) => `libcactus.${platform === 'darwin' ? 'dylib' : platform === 'win32' ? 'dll' : 'so'}`

/** One file out of a zip (a wheel), without a zip library: the central directory gives its offset and size */
export function zipMember(zip: Buffer, name: string): Buffer {
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  if (eocd < 0) throw new Error('not a zip')
  const count = zip.readUInt16LE(eocd + 10)
  let p = zip.readUInt32LE(eocd + 16)
  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) throw new Error('bad zip directory')
    const method = zip.readUInt16LE(p + 10), size = zip.readUInt32LE(p + 20), nameLen = zip.readUInt16LE(p + 28)
    const extra = zip.readUInt16LE(p + 30), comment = zip.readUInt16LE(p + 32), local = zip.readUInt32LE(p + 42)
    const entry = zip.subarray(p + 46, p + 46 + nameLen).toString('utf8')
    if (entry === name) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
      const data = zip.subarray(start, start + size)
      if (method === 0) return Buffer.from(data)
      if (method === 8) return inflateRawSync(data)
      throw new Error(`unsupported zip method ${method}`)
    }
    p += 46 + nameLen + extra + comment
  }
  throw new Error(`${name} is not in the archive`)
}

/** the library and weights in dir, downloaded and checked the first time */
export async function ensureMirage(dir: string, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<{ lib: string; weights: string }> {
  const key = `${process.platform}-${process.arch}`
  const wheel = WHEELS[key]
  if (!wheel) throw new Error(`Mirage has no engine for ${key}`)
  mkdirSync(dir, { recursive: true })
  const lib = join(dir, libName(process.platform))
  const libMarker = `${lib}.from`
  const whl = `cactus_runtime-${ENGINE.version}-py3-none-${wheel.tag}.whl`
  const total = wheel.bytes + WEIGHTS.bytes
  if (!existsSync(lib) || !existsSync(libMarker) || readFileSync(libMarker, 'utf8') !== wheel.sha256) {
    const file = await ensureFile({ url: `https://huggingface.co/Cactus-Compute/cactus/resolve/${ENGINE.revision}/releases/${ENGINE.version}/python/${whl}`,
      sha256: wheel.sha256, sizeGB: wheel.bytes / 1e9, dir, fileName: whl, onProgress: (p) => onProgress?.(p.fraction * wheel.bytes / total), signal })
    const data = zipMember(readFileSync(file), `cactus/${libName(process.platform)}`)
    writeFileSync(`${lib}.tmp`, data, { mode: 0o755 })
    renameSync(`${lib}.tmp`, lib)
    writeFileSync(libMarker, wheel.sha256)
  }
  const weights = await ensureFile({ url: WEIGHTS.url, sha256: WEIGHTS.sha256, sizeGB: WEIGHTS.bytes / 1e9, dir, fileName: 'mirage.cact',
    onProgress: (p) => onProgress?.((wheel.bytes + p.fraction * WEIGHTS.bytes) / total), signal })
  onProgress?.(1)
  return { lib, weights }
}

export type MirageText = { string: string; bbox: [number, number, number, number]; score: number }
export type MirageResult = { scene?: Record<string, string>; text?: MirageText[]; objects?: Array<{ name: string; score: number }>; reasoning?: string }

type Native = { describe(rgb: Buffer, w: number, h: number, options: string | null, language: string | null, keywords: string | null, out: Buffer, outLen: number): number; lastError(): string }

/** The model, loaded once; describe() runs one image at a time */
export function openMirage(paths: { lib: string; weights: string }) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const koffi = require('koffi') as typeof import('koffi')
  const lib = koffi.load(paths.lib)
  const load = lib.func('int cactus_load(const uint8_t *data, uint64_t len)')
  const models = lib.func('int cactus_models()')
  const native: Native = {
    describe: lib.func('int cactus_describe(const uint8_t *rgb, int w, int h, const char *options, const char *language, const char *keywords, uint8_t *out, int outLen)'),
    lastError: lib.func('const char *cactus_last_error()'),
  }
  const weights = readFileSync(paths.weights)
  if (load(weights, weights.length) < 0) throw new Error(`Mirage did not load: ${native.lastError()}`)
  if (!(models() & 4)) throw new Error('not a Mirage model')
  const out = Buffer.alloc(4 * 1024 * 1024)
  return {
    /** rgb: packed 8-bit RGB, width × height × 3 */
    describe(rgb: Buffer, width: number, height: number, options: Record<string, unknown> = {}): MirageResult {
      out.fill(0, 0, 16)
      const code = native.describe(rgb, width, height, JSON.stringify(options), null, null, out, out.length)
      if (code < 0) throw new Error(`Mirage failed: ${native.lastError()}`)
      const end = out.indexOf(0)
      return JSON.parse(out.subarray(0, end < 0 ? out.length : end).toString('utf8'))
    },
  }
}
export type Mirage = ReturnType<typeof openMirage>

/** BGRA (Electron's NativeImage.toBitmap) to packed RGB */
export function bgraToRgb(bgra: Buffer, width: number, height: number): Buffer {
  const rgb = Buffer.alloc(width * height * 3)
  for (let i = 0, o = 0; i < width * height * 4; i += 4, o += 3) { rgb[o] = bgra[i + 2]; rgb[o + 1] = bgra[i + 1]; rgb[o + 2] = bgra[i] }
  return rgb
}

/** what the slide says, top to bottom, left to right: Mirage's text lines over a low confidence floor */
export function slideText(r: MirageResult, minScore = 0.2): string {
  const lines = (r.text ?? []).filter((t) => t.score >= minScore && t.string.trim())
  lines.sort((a, b) => (Math.abs(a.bbox[1] - b.bbox[1]) < 12 ? a.bbox[0] - b.bbox[0] : a.bbox[1] - b.bbox[1]))
  return lines.map((t) => t.string.trim()).join('\n')
}

export const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex')
