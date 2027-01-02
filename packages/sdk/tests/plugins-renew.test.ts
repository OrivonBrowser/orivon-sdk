// A plugin's program that an older orivon-shim rewrote ahead: a site carries it as today's rewrites it, and its new SHA-256
// stands wherever the plugin told the old one. What may not be changed, or could not be told of it, is left as it is.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildPlugins } from '../src/plugins/build.ts'
import { loadPlugins } from '../src/plugins/find.ts'
import { hint } from '../src/findings.ts'
import * as words from '../src/words.ts'
import { projectOf } from './own-bundler-support.ts'
import { installPlugin, packageWith, setupCode } from './plugins-support.ts'

const section = (id: number, bytes: readonly number[]): number[] => [id, bytes.length, ...bytes]
const named = (text: string): number[] => [text.length, ...Buffer.from(text)]
const mark = (version: number): number[] => [0, 97, 115, 109, 1, 0, 0, 0, ...section(0, [...named('orivon.runnable'), version])]
/** A memory its threads share, of `pages` at first. */
const memory = (pages: number): number[] => section(2, [1, ...named('env'), ...named('memory'), 2, 3, pages, 16])
/** A program marked with the number an older host gave its rewriting. */
const OLD = Buffer.from([...mark(1), ...memory(1)])
/** The functions an older host put in place of `memory.size` and `memory.grow`: the second as far as it is told by. Page 1 of the memory holds its size. */
const SIZE = [1, 1, 0x7f, 0x41, 1, 0x3f, 0, 0x22, 0, 0x20, 0, 0x41, 2, 0x46, 0x1b, 0x0b]
const GROW = [1, 3, 0x7f, 0x41, 0x80, 0x80, 4, 0x20, 3, 0x20, 2, 0xfe, 0x48, 2, 0, 0x0b]
/** A program marked with today's number that still has them. */
const STEPLESS = Buffer.from([...mark(2), ...section(1, [2, 0x60, 0, 1, 0x7f, 0x60, 1, 0x7f, 1, 0x7f]), ...memory(2), ...section(3, [2, 0, 1]),
  ...section(10, [2, SIZE.length, ...SIZE, GROW.length, ...GROW]), ...section(0, [...named('orivon.size'), 1])])
const sum = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

const CODE = `import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const at = (name) => new URL(name, import.meta.url)
${setupCode(`
  return { async build () {
    const bytes = readFileSync(at('tool.wasm'))
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    writeFileSync(join(app.scratch, 'start.js'), 'export const sum = "' + sha256 + '"')
    const files = { 'tool.wasm': bytes, 'site.json': Buffer.from(JSON.stringify({ sha256, ...app.options })), 'SOURCE.txt': readFileSync(at('papers')) }
    if (app.options.deep !== undefined) files['app/SOURCE.txt'] = Buffer.from('the source of something else')
    if (app.options.list === true) files['list.json'] = Buffer.from(JSON.stringify(createHash('sha256').update(files['site.json']).digest('hex')))
    return { files, early: { command: '/x', argv0: 'x', args: [], env: {}, cwd: '/', pipes: [], sha256, files: [] } }
  } }`)}`

async function built (program: Buffer, { papers = 'The source is elsewhere.', options = {}, code = '' } = {}) {
  const app = projectOf({ 'package.json': packageWith({ dependencies: ['tool'] }), 'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'index.html' }, plugins: { tool: options } }) })
  installPlugin(app.dir, 'tool', CODE)
  const home = join(app.dir, 'node_modules/tool')
  writeFileSync(join(home, 'tool.wasm'), program)
  writeFileSync(join(home, 'papers'), papers)
  writeFileSync(join(home, 'page.js'), code)
  const made = await buildPlugins(app, await loadPlugins(app, { mode: 'build', env: {} }))
  const files = made.built?.files.get('tool')
  return { files, findings: made.findings, early: made.built?.early?.sha256, text: (name: string) => files?.get(name)?.toString() ?? '', scratch: readFileSync(join(app.stateDir, 'plugins/tool/start.js'), 'utf8') }
}

describe('a program rewritten ahead', () => {
  it('by an older host is rewritten, and told by its new SHA-256 everywhere, with its papers saying so', async () => {
    const { files, findings, early, text, scratch } = await built(OLD)
    const now = files?.get('tool.wasm') as Buffer
    expect(now.equals(OLD)).toBe(false)
    expect(WebAssembly.validate(Uint8Array.from(now))).toBe(true)
    expect([early, JSON.parse(text('site.json')).sha256]).toEqual([sum(now), sum(now)])
    expect(scratch).toBe(`export const sum = "${sum(now)}"`)
    expect(text('SOURCE.txt')).toMatch(new RegExp(`^The source is elsewhere\\.[^]*orivon-shim \\d+\\.\\d+\\.\\d+[^]*${sum(OLD)}[^]*${sum(now)}\n$`))
    expect(findings).toEqual([hint('tool', words.pluginRenewed('tool.wasm'))])
    // It is this host's then, and stays as it is.
    expect((await built(now)).findings).toEqual([])
  }, 180_000)

  it('by one before memory grew in large steps is given them', async () => {
    const { files, findings } = await built(STEPLESS)
    const now = files?.get('tool.wasm') as Buffer
    expect(WebAssembly.validate(Uint8Array.from(now))).toBe(true)
    expect(now.length).toBeGreaterThan(STEPLESS.length)
    expect(findings).toEqual([hint('tool', words.pluginRenewed('tool.wasm'))])
  }, 180_000)

  it('is left as it is where its papers name it, where it is told in pieces, and where code has its SHA-256 written in', async () => {
    for (const given of [{ papers: `The source of ${sum(OLD)}` }, { options: { sums: ['0'] } }, { code: `check('${sum(OLD)}')` }]) {
      const { files, findings, early, scratch } = await built(OLD, given)
      expect(files?.get('tool.wasm')?.equals(OLD)).toBe(true)
      expect([early, findings]).toEqual([sum(OLD), []])
      expect(scratch).toContain(sum(OLD))
    }
  }, 180_000)

  it('leaves the SOURCE.txt of other folders alone, and is left as it is where a file it is told in is told by its own SHA-256', async () => {
    const other = Buffer.from('the source of something else')
    const deep = await built(OLD, { options: { deep: sum(other) } })
    expect(deep.files?.get('tool.wasm')?.equals(OLD)).toBe(false)
    expect(deep.text('app/SOURCE.txt')).toBe(other.toString())
    const listed = await built(OLD, { options: { list: true } })
    expect(listed.files?.get('tool.wasm')?.equals(OLD)).toBe(true)
    expect(listed.findings).toEqual([])
  }, 180_000)

  it('by nobody is no business of the SDK', async () => {
    const plain = Buffer.from([0, 97, 115, 109, 1, 0, 0, 0])
    const { files, findings } = await built(plain)
    expect(files?.get('tool.wasm')?.equals(plain)).toBe(true)
    expect(findings).toEqual([])
  })
})
