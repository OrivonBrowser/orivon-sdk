// The SDK's own bundler as `build` asks it: minified, with the names of functions kept. What `start` asks for is the plain
// bundle, which `own-bundler.test.ts` holds.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { ownBundler } from '../src/bundle/own-bundler.ts'
import type { WritingBundler } from '../src/bundle/own-bundler.ts'
import type { Project } from '../src/project.ts'
import { SHIM, SHIM_REAL, folder, importBuilt, pageInput, projectOf, read } from './own-bundler-support.ts'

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
    expect(text.length).toBeLessThan(readable.length / 2)
    expect(readable, 'the plain bundle names its modules').toContain('// js/lib/describe.js')
    expect(text, 'the minified one does not').not.toContain('// js/lib/describe.js')
    expect(text).not.toContain('A comment of the project')
    expect(text.trimEnd().split('\n').length, 'a minified script is a few long lines').toBeLessThan(20)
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
})
