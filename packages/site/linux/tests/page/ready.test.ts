// A program rewritten ahead by an older host, as a Linux program's site carries it: the project's own, which an X server
// runs, and one among the files the developer gave.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import plugin from '../../site.js'
import { isReady, renewed } from '../../serve/ready.js'

const section = (id: number, bytes: readonly number[]): number[] => [id, bytes.length, ...bytes]
const named = (text: string): number[] => [text.length, ...Buffer.from(text)]
/** A threaded program that speaks X11, `mark` the number of its rewriting. */
const program = (mark?: number): Uint8Array => Uint8Array.from([0, 97, 115, 109, 1, 0, 0, 0,
  ...(mark === undefined ? [] : section(0, [...named('orivon.runnable'), mark])),
  ...section(2, [1, ...named('env'), ...named('memory'), 2, 0, 1]), ...section(0, named('/tmp/.X11-unix'))])
const [OLD, NEW] = [program(1), program(2)]

let dir: string
const put = (path: string, content: string | Uint8Array = 'x'): void => { mkdirSync(join(dir, path, '..'), { recursive: true }); writeFileSync(join(dir, path), content) }
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'linux-ready-'))
  for (const name of ['display.js', 'gpu-worker.js', 'sound.js', 'worklet.js']) put(`built/lib/${name}`)
  // The host's rewriting: the newest number in place of the one there.
  put('built/lib/runnable.js', "export const runnable = (bytes) => { const made = Uint8Array.from(bytes); made[26] = 2; return made }\n")
  put('built/package.json', '{ "type": "module" }')
  put('library/library.js')
})
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

it('is told by its first section, and no other file is touched', async () => {
  expect([OLD, NEW, program(), Uint8Array.of(1), new Uint8Array()].map(isReady)).toEqual([true, true, false, false, false])
  expect(await renewed(OLD, join(dir, 'built'))).toEqual(NEW)
  const other = program()
  expect(await renewed(other, join(dir, 'built'))).toBe(other)
  // No host to be had: it is served as it is.
  expect(await renewed(OLD, join(dir, 'nowhere'))).toBe(OLD)
})

it('is the newest in the site: the program, and what the files hold', async () => {
  for (const name of ['Xwayland', 'xsession']) put(`runtime/x11/bin/${name}`, program())
  put('app.wasm', OLD)
  put('share/tool.wasm', OLD)
  const made = await (plugin.setup({ dir, options: { program: 'app.wasm', files: 'share' }, address: '/orivon-linux/', limits: {}, runtime: join(dir, 'runtime'), built: join(dir, 'built'), library: join(dir, 'library') }).build as () => Promise<{ files: Record<string, Uint8Array> }>)()
  const all = Buffer.concat(Object.values(made.files).map((part) => Buffer.from(part)))
  expect(all.includes(Buffer.from(NEW))).toBe(true)
  expect(all.includes(Buffer.from(OLD))).toBe(false)
})
