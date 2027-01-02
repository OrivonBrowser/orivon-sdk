// The SDK's own bundler as `build` asks it: minified, with the names of functions kept, and with a source map beside each script
// when the project keeps them. What `start` asks for is the plain bundle, which `own-bundler.test.ts` holds.
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { transform } from 'esbuild-wasm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { ownBundler } from '../src/bundle/own-bundler.ts'
import { stableMap } from '../src/bundle/stable-map.ts'
import type { WritingBundler } from '../src/bundle/own-bundler.ts'
import type { Project } from '../src/project.ts'
import { SHIM, SHIM_REAL, folder, importBuilt, linesOfCode, pageInput, projectOf, read } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

/** A script that reads Node's `path` and fails three functions deep: the stack it leaves names each function. */
const SCRIPT = [
  'import path from \'node:path\'',
  'import { describe } from \'./lib/describe.js\'',
  'function readRecord (name) { return parseRow(path.join(\'rows\', name)) }',
  'function parseRow (text) { throw new Error(describe(text)) }',
  'export const failure = () => { try { readRecord(\'a\') } catch (error) { return { message: error.message, stack: error.stack } } }',
  ''
].join('\n')
const FILES = {
  'js/app.js': SCRIPT,
  'js/lib/describe.js': '// A comment of the project\'s own.\nexport const describe = (text) => `bad row ${text}`\n'
}

const ENTRY = (project: Project): Record<string, string> => ({ 'js/app': join(project.dir, 'js/app.js') })

describe('the SDK\'s own bundler, asked as build asks it', () => {
  let project: Project
  let bundler: WritingBundler

  beforeAll(async () => {
    project = projectOf(FILES)
    bundler = await ownBundler(project, SHIM)
  })

  afterAll(async () => {
    await bundler.close()
  })

  it('writes a smaller script when it is asked to minify, with no comment naming a module, and it runs as the plain one does', async () => {
    const plainOut = folder()
    const minOut = folder()
    const plain = await bundler.bundle(pageInput(ENTRY(project), plainOut, 'esm'))
    const minified = await bundler.bundle({ ...pageInput(ENTRY(project), minOut, 'esm'), minify: true })
    expect(plain.problems).toEqual([])
    expect(minified.problems).toEqual([])
    const text = read(minOut, minified.files['js/app'])
    const readable = read(plainOut, plain.files['js/app'])
    // The shim's tables are text no minifier shortens, so a share of the plain size measures them and not the minifying. The plain
    // bundle, minified whole with the same options, is what this one may not be larger than, but for the comments that go to its end.
    const whole = await transform(readable, { minify: true, keepNames: true, legalComments: 'eof', format: 'esm' })
    expect(text.length, 'as small as the plain bundle minified').toBeLessThan(whole.code.length * 1.02)
    expect(text.length, 'and smaller than the plain one').toBeLessThan(readable.length)
    expect(readable, 'the plain bundle names its modules').toContain('// js/lib/describe.js')
    expect(text, 'the minified one does not').not.toContain('// js/lib/describe.js')
    expect(text).not.toContain('A comment of the project')
    expect(linesOfCode(text.replace(/\/\*! Bundled license information:[\s\S]*\*\/\s*$/, '')), 'a minified script is a few long lines').toBeLessThan(20)
  })

  it('keeps the names of functions, so a stack trace of the minified script names them as the plain one does', async () => {
    const out = folder()
    writeFileSync(join(out, 'package.json'), '{ "type": "module" }\n')
    const made = await bundler.bundle({ ...pageInput(ENTRY(project), out, 'esm'), minify: true })
    const { failure } = await importBuilt(join(out, made.files['js/app'] ?? 'no such file')) as { failure: () => { message: string, stack: string } }
    const failed = failure()
    expect(failed.message).toBe('bad row rows/a')
    expect(failed.stack).toMatch(/at parseRow /)
    expect(failed.stack).toMatch(/at readRecord /)
    expect(failed.stack, 'a position is a column of one long line').toMatch(/js\/app\.[0-9a-f]{8}\.js:\d+:\d{3,}/)
  })

  it('writes the same bytes from the same source in another folder, with no name of either folder or of where the shim is', async () => {
    const elsewhere = projectOf(FILES)
    const other = await ownBundler(elsewhere, SHIM)
    try {
      const one = folder()
      const first = await bundler.bundle({ ...pageInput(ENTRY(project), one, 'esm'), minify: true })
      const second = await other.bundle({ ...pageInput(ENTRY(elsewhere), join(elsewhere.dir, '.orivon/raw'), 'esm'), minify: true })
      expect(second.files).toEqual(first.files)
      const text = read(one, first.files['js/app'])
      expect(read(join(elsewhere.dir, '.orivon/raw'), second.files['js/app'])).toBe(text)
      for (const place of [project.dir, elsewhere.dir, SHIM_REAL, SHIM]) expect(text.includes(place), `the script names ${place}`).toBe(false)
    } finally {
      await other.close()
    }
  })

  it('writes no source map and names none unless it is asked to, minified or not', async () => {
    const out = folder()
    const made = await bundler.bundle({ ...pageInput(ENTRY(project), out, 'esm'), minify: true })
    expect(readdirSync(join(out, 'js'))).toEqual([made.files['js/app']?.replace('js/', '')])
    expect(read(out, made.files['js/app'])).not.toContain('sourceMappingURL')
  })

  it('writes a source map beside each script when it is asked to, named in the script\'s last line, with the sources as the project names them', async () => {
    const out = folder()
    const made = await bundler.bundle({ ...pageInput(ENTRY(project), out, 'esm'), minify: true, sourceMaps: true })
    expect(made.problems).toEqual([])
    const file = made.files['js/app'] ?? ''
    expect(existsSync(join(out, `${file}.map`))).toBe(true)
    const text = read(out, file)
    expect(text.trimEnd().split('\n').at(-1)).toBe(`//# sourceMappingURL=${file.replace('js/', '')}.map`)
    const map = JSON.parse(read(out, `${file}.map`)) as { version: number, file: string, sources: string[], sourcesContent: string[], mappings: string }
    expect(map.version).toBe(3)
    expect(map.file).toBe(file.replace('js/', ''))
    expect(map.mappings.length).toBeGreaterThan(0)
    expect(map.sources).toContain('js/app.js')
    expect(map.sources).toContain('js/lib/describe.js')
    expect(map.sources.some((source) => source.startsWith('node_modules/orivon-shim/')), 'a file of the shim is named as the shim\'s package').toBe(true)
    for (const source of map.sources) {
      expect(source.startsWith('/') || source.startsWith('../'), `${source} is named by the way out of the project`).toBe(false)
      for (const place of [project.dir, SHIM_REAL, SHIM]) expect(source.includes(place), `${source} names ${place}`).toBe(false)
    }
    expect(map.sourcesContent[map.sources.indexOf('js/lib/describe.js')]).toContain('bad row')
  })

  it('names a source that esbuild writes as a file: address, as it does for one on another drive of Windows, as any other file', () => {
    const at = join(SHIM_REAL, 'package.json')
    const from = join(project.dir, 'dist', 'js')
    const written = JSON.stringify({ version: 3, sources: ['../../js/app.js', pathToFileURL(at).href, 'orivon-stub:fs'], sourcesContent: ['a', `import "${at}"`, `import ${JSON.stringify(at)}`], mappings: '' })
    const map = JSON.parse(stableMap(written, 'js/app.1234.js', from, (file) => (file === at ? 'node_modules/orivon-shim/package.json' : relative(project.dir, file).split(sep).join('/')))) as { sources: string[], sourcesContent: string[] }
    expect(map.sources).toEqual(['js/app.js', 'node_modules/orivon-shim/package.json', 'orivon-stub:fs'])
    expect(map.sourcesContent).toEqual(['a', `import "${at}"`, 'import "node_modules/orivon-shim/package.json"'])
  })

  it('writes the same script and the same map from the same source in another folder', async () => {
    const elsewhere = projectOf(FILES)
    const other = await ownBundler(elsewhere, SHIM)
    try {
      const one = folder()
      const two = join(elsewhere.dir, '.orivon/raw')
      const first = await bundler.bundle({ ...pageInput(ENTRY(project), one, 'esm'), minify: true, sourceMaps: true })
      const second = await other.bundle({ ...pageInput(ENTRY(elsewhere), two, 'esm'), minify: true, sourceMaps: true })
      expect(second.files).toEqual(first.files)
      const file = first.files['js/app'] ?? ''
      expect(read(two, file)).toBe(read(one, file))
      expect(read(two, `${file}.map`)).toBe(read(one, `${file}.map`))
    } finally {
      await other.close()
    }
  })
})
