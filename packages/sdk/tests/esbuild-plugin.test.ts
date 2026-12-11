// The esbuild plugin of orivon-sdk/esbuild, run in the SDK's own esbuild-wasm: a page built with the shim the SDK is given (the
// installed one, or the folder ORIVON_SHIM_ROOT names), and a build for Node over the small shim of the adapters' tests.
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { BuildFailure, BuildOptions } from 'esbuild-wasm'
import { afterAll, describe, expect, it } from 'vitest'
import { orivon } from '../src/adapters/esbuild.ts'
import { shimRoot } from '../src/shim-location.ts'
import * as words from '../src/words.ts'
import { folderOf, smallShim } from './adapter-support.ts'

const esbuild = createRequire(import.meta.url)('esbuild-wasm') as typeof import('esbuild-wasm')
afterAll(async () => { await esbuild.stop() })

const SHIM = shimRoot()
/** The shim's licence line: each file of the shim that a page bundle holds carries it. */
const NOTICE = '@orivon/shim, MIT License.'

/** The one script esbuild writes for `page.js` of a project holding `files`, with the plugin over `shim`. */
async function built (files: Readonly<Record<string, string>>, options: BuildOptions, shim = SHIM): Promise<string> {
  const root = folderOf(files)
  const result = await esbuild.build({ absWorkingDir: root, entryPoints: [join(root, 'page.js')], bundle: true, write: false, logLevel: 'silent', format: 'esm', ...options, plugins: [orivon({ shim })] })
  return result.outputFiles?.[0]?.text ?? ''
}

const PAGE = {
  'page.js': "import fs from 'node:fs'\nimport dep from 'cjs-dep'\nexport const read = () => fs.readFileSync('notes.txt', 'utf8')\nexport const emits = dep.emits\n",
  'node_modules/cjs-dep/package.json': '{ "name": "cjs-dep", "version": "1.0.0", "main": "index.js" }',
  'node_modules/cjs-dep/index.js': "const EventEmitter = require('events')\nmodule.exports = { emits: typeof EventEmitter === 'function' }\n"
}

describe('the plugin an esbuild project builds with', () => {
  it('is one plugin named orivon, made by orivon() from orivon-sdk/esbuild', () => {
    const plugin = orivon({ shim: SHIM })
    expect(plugin.name).toBe('orivon')
    expect(typeof plugin.setup).toBe('function')
  })
})

describe('a page built with it', () => {
  it('holds the shim in place of a built-in the page imports and of one a CommonJS package requires, and no import of either left', async () => {
    const text = await built(PAGE, { platform: 'browser' })
    expect(text).toContain(NOTICE)
    expect(text).not.toMatch(/\brequire\(["'](?:node:)?(?:fs|events)["']\)/)
    expect(text).not.toMatch(/\bfrom ["'](?:node:)?(?:fs|events)["']/)
  }, 60_000)

  it('keeps the shim\'s notice where the build asks for no legal comment at all', async () => {
    const text = await built(PAGE, { platform: 'browser', legalComments: 'none', minify: true })
    expect(text).toContain(NOTICE)
  }, 60_000)

  it('stops on a built-in the shim has no module for, by name and with the file that imports it', async () => {
    const failure = await built({ 'page.js': "import cluster from 'node:cluster'\nexport const fork = () => cluster.fork()\n" }, { platform: 'browser' }).then(() => undefined, (error: unknown) => error as BuildFailure)
    const texts = failure?.errors.map((error) => error.text) ?? []
    expect(texts).toHaveLength(1)
    expect(texts[0]).toContain(words.adaptersUnmapped('node:cluster'))
    expect(texts[0]).toMatch(/page\.js/)
  }, 60_000)
})

describe('a build for Node with it', () => {
  it('leaves every built-in to Node and sends electron to the shim\'s stand-in', async () => {
    const shim = smallShim()
    const text = await built({ 'page.js': "import fs from 'node:fs'\nimport { ipcRenderer } from 'electron'\nexport const both = [fs, ipcRenderer]\n" }, { platform: 'node' }, shim)
    expect(text).toMatch(/from "node:fs"/)
    expect(text).toContain('small-shim:electron-stub')
    expect(text).not.toContain('mark("electron")')
  }, 60_000)

  it('stops on a shim that ships no compiled modules, with the sentence that says so', async () => {
    const bare = folderOf({ 'package.json': JSON.stringify({ name: '@orivon/shim', version: '0.1.4' }) })
    const failure = await built({ 'page.js': "import { app } from 'electron'\nexport { app }\n" }, { platform: 'node' }, bare).then(() => undefined, (error: unknown) => error as BuildFailure)
    expect(failure?.errors.map((error) => error.text).join('\n')).toContain(words.adaptersShimNotBuilt(bare))
  }, 60_000)
})
