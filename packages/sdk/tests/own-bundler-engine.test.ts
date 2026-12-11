// An ES module the SDK's own bundler writes that holds the SQLite engine waits for the engine before its entry runs. The engine
// starts asynchronously and a database opens at once, so each entry here opens one in its first statement: a CommonJS file, an ES
// module with and without a default export, a script that exports nothing, and a script written in a page. Each bundle is loaded
// as a browser loads a module, with `sqlite3.wasm` answered from beside it, and must export what its entry alone would.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ownBundler } from '../src/bundle/own-bundler.ts'
import type { OwnBundleResult, WritingBundler } from '../src/bundle/own-bundler.ts'
import { blankedOutside } from '../src/detect/entries.ts'
import { SHIM, fetchOfFiles, folder, importBuilt, pageInput, projectOf, read } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const PAGE = '<!doctype html>\n<script type="module">\n  import { DatabaseSync } from \'node:sqlite\'\n  globalThis.openedInPage = new DatabaseSync(\':memory:\').isOpen\n</script>\n'
const FILES = {
  'orivon.json': '{ "name": "Notes" }\n',
  'common.js': 'const db = new (require(\'better-sqlite3\'))(\':memory:\')\nexports.opened = db.open\nexports.then = \'a member named then\'\n',
  'module.mjs': 'import { DatabaseSync } from \'node:sqlite\'\nconst db = new DatabaseSync(\':memory:\')\nexport const opened = db.isOpen\nexport default \'the default\'\n',
  'named.mjs': 'import { DatabaseSync } from \'node:sqlite\'\nexport const opened = new DatabaseSync(\':memory:\').isOpen\n',
  'script.js': 'const Database = require(\'better-sqlite3\')\nglobalThis.openedInScript = new Database(\':memory:\').open\n',
  'plain.mjs': 'export const joined = [\'a\', \'b\'].join(\'/\')\nexport default 1\n',
  'index.html': PAGE
}

describe('an ES module that holds the SQLite engine', () => {
  let bundler: WritingBundler
  let dir: string
  let out: string

  beforeAll(async () => {
    const project = projectOf(FILES)
    dir = project.dir
    out = folder()
    // Node reads a `.js` file as a module where the folder's package.json says so, as a browser reads the script of a module tag.
    writeFileSync(join(out, 'package.json'), '{ "type": "module" }\n')
    bundler = await ownBundler(project, SHIM)
  })

  afterAll(async () => {
    await bundler.close()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /** The entry `name` built from `file` as an ES module, with `written` read in place of the file where it is given. */
  const builtFrom = async (name: string, file: string, written?: string): Promise<OwnBundleResult> =>
    await bundler.bundle(pageInput({ [name]: join(dir, file) }, out, 'esm'), written === undefined ? {} : { [name]: written })

  /** What the bundle of `made` for `name` exports once it has run, with the engine's file answered from beside it. */
  async function ran (made: OwnBundleResult, name: string): Promise<Record<string, unknown>> {
    expect(made.problems).toEqual([])
    const asked: string[] = []
    vi.stubGlobal('fetch', fetchOfFiles(asked))
    const exported = { ...await importBuilt(join(out, made.files[name] ?? 'no such file')) }
    expect(asked, 'the engine is fetched from beside the module').toEqual([join(out, 'sqlite3.wasm')])
    return exported
  }

  it('opens a database in the first statement of a CommonJS entry, whose module.exports is the default', async () => {
    const exported = await ran(await builtFrom('common', 'common.js'), 'common')
    expect(exported).toEqual({ default: { opened: true, then: 'a member named then' } })
  })

  it('opens a database in the first statement of an ES module, and exports its names and its default', async () => {
    expect(await ran(await builtFrom('module', 'module.mjs'), 'module')).toEqual({ opened: true, default: 'the default' })
    expect(await ran(await builtFrom('named', 'named.mjs'), 'named'), 'no default where the entry has none').toEqual({ opened: true })
  })

  it('opens a database in the first statement of a script that exports nothing, and of one written in a page', async () => {
    expect(await ran(await builtFrom('script', 'script.js'), 'script')).toEqual({})
    expect((globalThis as { openedInScript?: unknown }).openedInScript).toBe(true)
    const start = PAGE.indexOf('>', PAGE.indexOf('<script')) + 1
    const inline = await builtFrom('index.script1', 'index.html', blankedOutside(PAGE, [{ start, end: PAGE.indexOf('</script>') }]))
    expect(await ran(inline, 'index.script1')).toEqual({})
    expect((globalThis as { openedInPage?: unknown }).openedInPage).toBe(true)
  })

  it('leaves an ES module that holds no engine as its entry alone is bundled', async () => {
    const made = await builtFrom('plain', 'plain.mjs')
    expect(made.problems).toEqual([])
    const text = read(out, made.files['plain'])
    expect(text).not.toMatch(/sqlite/i)
    expect(text).not.toMatch(/^await /m)
    expect({ ...await importBuilt(join(out, made.files['plain'] ?? 'no such file')) }).toEqual({ joined: 'a/b', default: 1 })
  })
})
