// A name the main process or the preload reads that nothing declares: found in the bundle with the SDK's own reading of scopes,
// said once at the first place the source reads it, and bundled as a member of `globalThis`, which reads undefined where the
// plain name would stop the app. The real case is a constant a script of the app's own build writes into the built file.
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { freeNamesIn } from '../src/electron/free-names.ts'
import * as words from '../src/words.ts'
import { SHIM_BOOTS } from './electron-support.ts'
import { partsOf, runBundle, said } from './electron-parts-support.ts'
import { folder, projectOf } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

describe('the free names of a bundle', () => {
  const names = (text: string): string[] => freeNamesIn(text)

  it('are the names read that no scope declares and neither a page nor Node has', () => {
    const text = [
      '(() => {',
      '  var declared = 1, use = () => declared, list = [use]',
      '  function named (parameter, { taken, renamed: other }, ...rest) { return [parameter, taken, other, rest, declared, FREE_ONE, window.FREE_PROPERTY, { FREE_SHORT }, { FREE_KEY: 1 }] }',
      '  const paths = new Set(__ALLOWED_PATHS__)',
      '  try { named() } catch (caught) { use(caught) }',
      '  for (const each of list) use(each)',
      '  for (var index = 0; index < 1; index++) { var hoisted = index }',
      '  use(hoisted, paths, FREE_ONE)',
      '  class Thing { method () { return [Thing, this.FREE_MEMBER] } }',
      '  label: for (;;) break label',
      '  use(Thing, function inner () { return inner })',
      '})()',
      ''
    ].join('\n')
    expect(names(text)).toEqual(['FREE_ONE', 'FREE_SHORT', '__ALLOWED_PATHS__'])
  })

  it('are not the names of JavaScript, of a page, of a Worker or of Node, nor the names of a CommonJS module', () => {
    const text = 'use(Object, Promise, globalThis, undefined, NaN, window, document, navigator, localStorage, MutationObserver, fetch, WebAssembly, Intl, importScripts, process, Buffer, global, setImmediate, require, module, exports, __dirname, __filename)\nfunction use () { return arguments }\n'
    expect(names(text)).toEqual([])
  })

  it('are not a name the code asks about with typeof, nor one it assigns itself', () => {
    const text = "if (typeof MAYBE_THERE !== 'undefined') use(MAYBE_THERE)\nIMPLICIT = 4\nCOUNTER++\nuse(IMPLICIT, COUNTER, define)\nfunction use () {}\nif (typeof define === 'function') define([])\n"
    expect(names(text)).toEqual([])
  })

  it('are not a name the code asks the global object about, nor one it writes by taking a value apart', () => {
    const text = "if ('CAST' in window) use(CAST)\nif (window.PLAYER && PLAYER.ready) use(PLAYER)\nglobalThis.SET_HERE = 1\n;[FIRST, { SECOND, third: THIRD = 3 }] = use()\nuse(SET_HERE, FIRST, SECOND, THIRD, NEVER_ASKED)\nfunction use () { return [1, {}] }\n"
    expect(names(text)).toEqual(['NEVER_ASKED'])
  })

  it('are told apart from a name another function declares', () => {
    const text = 'function one () { const STAMP = 1; return STAMP }\nfunction two () { return STAMP }\nuse(one, two)\nfunction use () {}\n'
    expect(names(text)).toEqual(['STAMP'])
  })
})

describe.skipIf(!SHIM_BOOTS)('a free name in the main process of an app', () => {
  const APP = {
    'package.json': JSON.stringify({ name: 'free-app', version: '1.0.0', main: 'src/main/index.js' }),
    'orivon.json': JSON.stringify({ electron: { main: 'src/main/index.js', page: 'index.html' } }),
    'index.html': '<!doctype html>\n<title>App</title>\n',
    'src/main/index.js': [
      "import { app } from 'electron'",
      "import { paths } from './paths.js'",
      '',
      '// Written into the built file by a script of the app, after its own bundler ran.',
      'const allowed = new Set(__ALLOWED_PATHS__)',
      'app.whenReady().then(() => { globalThis.__started = [allowed.size, paths(), typeof __MAYBE__] })',
      ''
    ].join('\n'),
    'src/main/paths.js': "const __ALLOWED_PATHS__ = ['local']\nexport const paths = () => [__ALLOWED_PATHS__.length,\n  BUILD_STAMP]\n"
  }

  it('is said where the source first reads it, and reads undefined in the bundle instead of stopping the app', async () => {
    const project = projectOf(APP)
    const made = await partsOf(project)
    expect(said(made.findings, 'problem')).toEqual([])
    expect(said(made.findings, 'warning')).toEqual([
      { file: 'src/main/paths.js:3', what: words.electronFreeName('BUILD_STAMP') },
      { file: 'src/main/index.js:5', what: words.electronFreeName('__ALLOWED_PATHS__') }
    ])
    const text = made.text('main')
    expect(text).toContain('new Set(globalThis.__ALLOWED_PATHS__)')
    expect(text).toContain('globalThis.BUILD_STAMP')
    expect(text, 'a name the code asks about is left as written').toContain('typeof __MAYBE__')
    expect(text, 'the constant another file declares under the same name is that file\'s own').toMatch(/__ALLOWED_PATHS__\d* = \["local"\]/)

    const ran = runBundle(text, { electron: { app: { whenReady: () => ({ then: (start: () => void) => { start() } }) } } })
    expect(ran['__started']).toEqual([0, [1, undefined], 'undefined'])
    expect(readdirSync(join(made.outDir, 'orivon-electron')).filter((name) => name.startsWith('main.')), 'the bundle made to find the names is gone').toHaveLength(1)
  })

  it('is said as it is when the part is asked for minified, which is read as a developer reads it and written once, minified', async () => {
    const project = projectOf(APP)
    const readable = await partsOf(project)
    const made = await partsOf(project, folder(), true)
    expect(said(made.findings, 'problem')).toEqual([])
    expect(said(made.findings, 'warning')).toEqual(said(readable.findings, 'warning'))
    const text = made.text('main')
    expect(text.length).toBeLessThan(readable.text('main').length)
    expect(text, 'no comment names a module').not.toContain('// src/main/paths.js')
    expect(text).toContain('globalThis.__ALLOWED_PATHS__')
    expect(readdirSync(join(made.outDir, 'orivon-electron')).filter((name) => name.startsWith('main.')), 'the readable bundle is no file of the site').toHaveLength(1)
    const ran = runBundle(text, { electron: { app: { whenReady: () => ({ then: (start: () => void) => { start() } }) } } })
    expect(ran['__started']).toEqual([0, [1, undefined], 'undefined'])
  })

  it('reads what the page set under that name, when it set one', async () => {
    const made = await partsOf(projectOf(APP))
    const text = `Object.assign(globalThis, { __ALLOWED_PATHS__: ['/index.html', '/app.js'], BUILD_STAMP: 7 });\n${made.text('main')}`
    const ran = runBundle(text, { electron: { app: { whenReady: () => ({ then: (start: () => void) => { start() } }) } } })
    expect(ran['__started']).toEqual([2, [1, 7], 'undefined'])
  })

  it('is said in a process where its source reads it, and reads undefined there, as in the main process', async () => {
    const project = projectOf({
      ...APP,
      'orivon.json': JSON.stringify({ electron: { main: 'src/main/index.js', page: 'index.html', processes: ['src/worker.js'] } }),
      'src/worker.js': 'globalThis.__worker = [typeof __MAYBE__, WORKER_STAMP]\n'
    })
    const made = await partsOf(project)
    expect(said(made.findings, 'problem')).toEqual([])
    expect(said(made.findings, 'warning')).toContainEqual({ file: 'src/worker.js:1', what: words.electronFreeName('WORKER_STAMP') })
    const text = made.processText('src/worker.js')
    expect(text).toContain('globalThis.WORKER_STAMP')
    expect(runBundle(text)['__worker']).toEqual(['undefined', undefined])
  })

  it('is found again in a second build of the same source, which writes the same file', async () => {
    const project = projectOf(APP)
    const first = await partsOf(project)
    const second = await partsOf(project, first.outDir)
    expect(second.parts?.main).toEqual(first.parts?.main)
    expect(second.findings).toEqual(first.findings)
  })
})
