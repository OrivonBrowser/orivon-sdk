// libs/source.sh, what every recipe stands on, run as the recipes run it: in bash.
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'

const source = fileURLToPath(new URL('../libs/source.sh', import.meta.url))
const has = (command: string) => { try { execFileSync(command, ['--version'], { stdio: 'ignore' }); return true } catch { return false } }
let work = ''
beforeEach(() => { work = mkdtempSync(join(tmpdir(), 'recipes-')) })
afterEach(() => { rmSync(work, { recursive: true, force: true }) })

describe.skipIf(process.platform !== 'linux' || !has('flock'))('the sources of the recipes', () => {
  test('a step that failed under meson says why', () => {
    writeFileSync(join(work, 'configure.log'), 'The Meson build system\nmeson.build:3:0: ERROR: Dependency "expat" not found\n')
    const run = () => execFileSync('bash', ['-c', `. "${source}"; first_errors "${work}/make.log" "${work}/configure.log"`], { encoding: 'utf8' })
    expect(run).toThrow(expect.objectContaining({ stdout: expect.stringContaining('Dependency "expat" not found') as string }) as Error)
  })

  test('the compiler behind the folder of links finds the one it stands in front of', () => {
    for (const folder of ['tools/llvm/bin', 'tools/llvm/mended', 'out']) mkdirSync(join(work, folder), { recursive: true })
    writeFileSync(join(work, 'tools/llvm/bin/clang'), '#!/bin/sh\nexec "${0%/*}/../mended/clang" "$@"\n')
    writeFileSync(join(work, 'tools/llvm/mended/clang'), '#!/bin/sh\necho compiled\n')
    for (const file of ['bin/clang', 'mended/clang']) chmodSync(join(work, 'tools/llvm', file), 0o755)
    // As the C library's wasm_env_file does it.
    const theirs = `wasm_env_file () { mkdir -p "$OUT/llvm/bin" && ln -sfn "${work}/tools/llvm/bin/"* "$OUT/llvm/bin/"; }`
    expect(execFileSync('bash', ['-c', `${theirs}; OUT="${work}/out"; . "${source}"; wasm_env_file && "$OUT/llvm/bin/clang"`], { encoding: 'utf8' })).toBe('compiled\n')
  })

  test('two builds started at the same moment both find the whole source', async () => {
    mkdirSync(join(work, 'dl'))
    mkdirSync(join(work, 'bin'))
    mkdirSync(join(work, 'lib-1'))
    writeFileSync(join(work, 'lib-1/meson.build'), 'project()\n')
    execFileSync('tar', ['-czf', join(work, 'dl/lib-1.tar.gz'), '-C', work, 'lib-1'])
    const sum = createHash('sha256').update(readFileSync(join(work, 'dl/lib-1.tar.gz'))).digest('hex')
    // A tar that takes its time: a second build that did not wait would take the folder from under the first.
    writeFileSync(join(work, 'bin/tar'), `#!/bin/sh\nif mkdir "${work}/first" 2> /dev/null; then /usr/bin/tar "$@" && sleep 1 && [ -f "$5/meson.build" ]; else sleep 2 && exec /usr/bin/tar "$@"; fi\n`)
    chmodSync(join(work, 'bin/tar'), 0o755)
    const build = () => new Promise<number | null>((done) => {
      spawn('bash', ['-c', `. "${source}"; WORK="${work}" LIBS="${work}" NAME=lib URL=x/lib-1.tar.gz SUM=${sum} source_tree "${work}/src/lib-1" && [ -f "${work}/src/lib-1/meson.build" ]`], { env: { ...process.env, PATH: `${work}/bin:${process.env['PATH'] ?? ''}` } }).on('close', done)
    })
    const first = build()
    await new Promise((later) => setTimeout(later, 500))
    expect(await Promise.all([first, build()])).toEqual([0, 0])
  })
})

describe('every file that takes the C library\'s steps', () => {
  test('takes ours after them, which link the compiler where it looks', () => {
    const libs = fileURLToPath(new URL('../libs', import.meta.url))
    for (const name of readdirSync(libs).filter((each) => each.endsWith('.sh'))) {
      const text = readFileSync(join(libs, name), 'utf8')
      if (/^\. .*programs\/lang[\w-]*\/common\.sh/m.test(text)) expect(text, name).toMatch(/programs\/lang[\w-]*\/common\.sh"\n[\s\S]*source\.sh"/)
    }
  })
})
