// The SDK's own bundler with the shim's modules inside the bundle, against the shim itself (the one ORIVON_SHIM_ROOT names, else
// the installed one): a module script of a page, a script that calls require, a Node module the shim has none for, the same bytes
// from the same source wherever it is built, and an await outside every function.
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { blankedOutside } from '../src/detect/entries.ts'
import { ownBundler } from '../src/bundle/own-bundler.ts'
import type { WritingBundler } from '../src/bundle/own-bundler.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { SHIM, SHIM_REAL, folder, pageInput, projectOf, read } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const PAGE = '<!doctype html>\n<title>Notes</title>\n<script type="module">\n  import { readFile } from \'node:fs/promises\'\n  import { label } from \'./lib/label.js\'\n  document.title = label(await readFile(\'/notes.txt\', \'utf8\'))\n</script>\n'
const FILES = {
  'index.html': PAGE,
  'lib/label.js': 'export const label = (text) => `Notes: ${text}`\n',
  'js/app.js': 'const path = require(\'node:path\')\nglobalThis.joined = path.join(\'a\', \'b\')\n',
  'js/cluster.mjs': 'import { helper } from \'./helper.mjs\'\nhelper()\n',
  'js/helper.mjs': '// Starts the workers.\nimport quic from \'node:quic\'\nexport const helper = () => quic.isPrimary\n',
  'js/awaits.js': 'const fs = require(\'fs\')\nconst text = await fs.promises.readFile(\'/x\', \'utf8\')\nconsole.log(text)\n',
  'js/styled.mjs': 'import \'./look.css\'\nimport \'node:path\'\n',
  'js/look.css': 'body { margin: 0 }\n'
}

/** The page's text with all but its one script blanked: what a script written in a page is handed in as. */
const scriptOf = (page: string): string => blankedOutside(page, [{ start: page.indexOf('>', page.indexOf('<script')) + 1, end: page.indexOf('</script>') }])

describe('the SDK\'s own bundler, with the shim\'s modules in the bundle', () => {
  let project: Project
  let bundler: WritingBundler
  let out: string

  beforeAll(async () => {
    project = projectOf(FILES)
    bundler = await ownBundler(project, SHIM)
    out = folder()
  })

  afterAll(async () => {
    await bundler.close()
  })

  it('builds the module script of a plain page that imports node:fs/promises as an ES module that holds the shim\'s fs', async () => {
    const built = await bundler.bundle(pageInput({ 'index.script1': join(project.dir, 'index.html') }, out, 'esm'), { 'index.script1': scriptOf(PAGE) })
    expect(built.problems).toEqual([])
    expect(built.files['index.script1']).toMatch(/^index\.script1\.[0-9a-f]{8}\.js$/)
    const text = read(out, built.files['index.script1'])
    expect(text).toContain('// node_modules/orivon-shim/src/shim/fs/promises.ts')
    expect(text).toContain('orivon-shim, MIT License')
    expect(text).toContain('// lib/label.js')
    expect(text, 'an ES module, with the page\'s await where it was').toMatch(/^document\.title = label\(await readFile\("\/notes\.txt", "utf8"\)\);$/m)
    expect(text.startsWith('(() => {')).toBe(false)
    expect(built.topLevelAwait).toBe(true)
    expect(built.inputs).toContain(join(project.dir, 'index.html'))
    expect(built.inputs).toContain(join(project.dir, 'lib/label.js'))
    expect(built.inputs).toContain(join(SHIM_REAL, 'src/shim/fs/promises.ts'))
  })

  it('builds a script that calls require(\'node:path\') as one function that runs at once, and it runs', async () => {
    const built = await bundler.bundle(pageInput({ 'js/app': join(project.dir, 'js/app.js') }, out, 'iife'))
    expect(built.problems).toEqual([])
    expect(built.topLevelAwait).toBe(false)
    expect(built.files).toEqual({ 'js/app': expect.stringMatching(/^js\/app\.[0-9a-f]{8}\.js$/) as string })
    const text = read(out, built.files['js/app'])
    expect(text.startsWith('"use strict";\n(() => {') || text.startsWith('(() => {')).toBe(true)
    expect(text.trimEnd().endsWith('})();') || text.includes('})();\n/*!')).toBe(true)
    // A page has a `window`: the shim gives a realm with neither that nor a `process` a Worker's globals.
    const page: { joined?: string, window: object } = { window: {} }
    vm.runInNewContext(text, { globalThis: page, process, console, TextEncoder, TextDecoder })
    expect(page.joined).toBe('a/b')
  })

  it('says node:quic by name, with the file and the line that imports it, and writes nothing', async () => {
    const built = await bundler.bundle(pageInput({ 'js/cluster': join(project.dir, 'js/cluster.mjs') }, out, 'esm'))
    expect(built.problems).toEqual([{ level: 'problem', file: 'js/helper.mjs:2', what: '\'node:quic\' is a Node builtin the Orivon shim has no module for' }])
    expect(built.files).toEqual({})
    expect(built.notes).toEqual([])
    expect(built.inputs).toEqual([join(project.dir, 'js/cluster.mjs'), join(project.dir, 'js/helper.mjs')])
    expect(readdirSync(out).filter((name) => name.startsWith('cluster'))).toEqual([])
  })

  it('writes the same bytes twice, and from the same source in another folder, with no name of either folder or of where the shim is', async () => {
    const again = folder()
    const elsewhere = projectOf(FILES)
    const other = await ownBundler(elsewhere, SHIM)
    try {
      const entry = (dir: string): Record<string, string> => ({ 'js/app': join(dir, 'js/app.js'), page: join(dir, 'index.html') })
      const first = await bundler.bundle(pageInput(entry(project.dir), out, 'esm'), { page: scriptOf(PAGE) })
      const second = await bundler.bundle(pageInput(entry(project.dir), again, 'esm'), { page: scriptOf(PAGE) })
      const third = await other.bundle(pageInput(entry(elsewhere.dir), join(elsewhere.dir, '.orivon/raw'), 'esm'), { page: scriptOf(PAGE) })
      expect(first.problems).toEqual([])
      expect(Object.keys(first.files)).toEqual(['js/app', 'page'])
      expect(second.files).toEqual(first.files)
      expect(third.files).toEqual(first.files)
      for (const file of Object.values(first.files)) {
        const text = read(out, file)
        expect(read(again, file)).toBe(text)
        expect(read(join(elsewhere.dir, '.orivon/raw'), file)).toBe(text)
        for (const place of [project.dir, elsewhere.dir, SHIM_REAL, SHIM]) expect(text.includes(place), `${file} names ${place}`).toBe(false)
        expect(text, 'no module named by the way out of the project').not.toMatch(/^\s*(?:\/\/ |")\.\.\//m)
      }
    } finally {
      await other.close()
    }
  })

  it('asked for a script, writes nothing for code that awaits outside every function, and says where; asked for an ES module, writes it', async () => {
    const script = await bundler.bundle(pageInput({ 'js/awaits': join(project.dir, 'js/awaits.js') }, out, 'iife'))
    expect(script.topLevelAwait).toBe(true)
    expect(script.files).toEqual({})
    expect(script.problems).toEqual([{ level: 'problem', file: 'js/awaits.js:2', what: words.bundleAwaitInScript }])
    const module = await bundler.bundle(pageInput({ 'js/awaits': join(project.dir, 'js/awaits.js') }, out, 'esm'))
    expect(module.topLevelAwait).toBe(true)
    expect(module.problems).toEqual([])
    expect(existsSync(join(out, module.files['js/awaits'] ?? 'none'))).toBe(true)
  })

  it('shows a problem in a script written in a page by the page and its line', async () => {
    const page = '<!doctype html>\n<script>\n  const os = require(\'node:os\')\n  const quic = require(\'node:quic\')\n</script>\n'
    const built = await bundler.bundle(pageInput({ 'about.script1': join(project.dir, 'about.html') }, out, 'iife'), { 'about.script1': scriptOf(page) })
    expect(built.problems).toEqual([{ level: 'problem', file: 'about.html:4', what: '\'node:quic\' is a Node builtin the Orivon shim has no module for' }])
  })

  it('refuses an entry that would write a style sheet beside its script', async () => {
    const built = await bundler.bundle(pageInput({ 'js/styled': join(project.dir, 'js/styled.mjs') }, out, 'esm'))
    expect(built.files).toEqual({})
    expect(built.problems).toEqual([{ level: 'problem', file: 'js/styled.mjs', what: words.bundleNotScript('js/styled.css') }])
  })
})
