#!/usr/bin/env node
// Builds spreix-asr: llama.cpp's llama-server at a pinned commit, which reads Hindi with Qwen3-ASR (src/main/asr/qwen.ts).
// One self-contained program (static ggml, so it never meets whisper-server's ggml libraries next to it in resources/bin).
// Mac: Metal, its shaders embedded. Windows and Linux: the processor, with AVX2 (any x64 laptop of the last ten years);
// the 0.6B model reads faster than the audio there. Needs git, cmake and a C++ compiler.
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { cpus } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const LLAMA_COMMIT = '779b413a673d8c05b3be7c7108bf5d5e45841f9b'
const win = process.platform === 'win32', mac = process.platform === 'darwin'
const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const script = fileURLToPath(import.meta.url)
const dir = join(app, 'native', '.llama-build')
const out = join(app, 'resources', 'bin', win ? 'spreix-asr.exe' : 'spreix-asr')
if (process.env.SPREIX_NO_ASR === '1') { console.log('spreix-asr left out (SPREIX_NO_ASR=1)'); process.exit(0) }
if (existsSync(out) && statSync(out).mtimeMs > statSync(script).mtimeMs) process.exit(0)

const run = (cmd, args) => { const r = spawnSync(cmd, args, { stdio: 'inherit' }); if (r.status !== 0) { console.error(`${cmd} ${args.join(' ')} failed`); process.exit(1) } }
if (!existsSync(join(dir, '.git'))) run('git', ['clone', '--quiet', '--filter=blob:none', 'https://github.com/ggml-org/llama.cpp.git', dir])
run('git', ['-C', dir, 'fetch', '--quiet', '--depth', '1', 'origin', LLAMA_COMMIT])
run('git', ['-C', dir, 'checkout', '--quiet', '--force', LLAMA_COMMIT])
const build = join(dir, 'build')
rmSync(build, { recursive: true, force: true })
const flags = ['-DCMAKE_BUILD_TYPE=Release', '-DBUILD_SHARED_LIBS=OFF', '-DLLAMA_CURL=OFF', '-DLLAMA_OPENSSL=OFF', '-DLLAMA_BUILD_TESTS=OFF', '-DLLAMA_BUILD_EXAMPLES=OFF', '-DGGML_NATIVE=OFF', '-DGGML_OPENMP=OFF']
if (mac) flags.push('-DGGML_METAL=ON', '-DGGML_METAL_EMBED_LIBRARY=ON', '-DCMAKE_OSX_ARCHITECTURES=arm64')
else flags.push('-DGGML_AVX=ON', '-DGGML_AVX2=ON', '-DGGML_FMA=ON', '-DGGML_F16C=ON')
if (win) flags.push('-DCMAKE_POLICY_DEFAULT_CMP0091=NEW', '-DCMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded')
run('cmake', ['-S', dir, '-B', build, ...flags])
run('cmake', ['--build', build, '--config', 'Release', '--target', 'llama-server', '-j', String(cpus().length)])
const built = win ? join(build, 'bin', 'Release', 'llama-server.exe') : join(build, 'bin', 'llama-server')
mkdirSync(dirname(out), { recursive: true })
copyFileSync(built, out)
console.log(`built ${out}`)
