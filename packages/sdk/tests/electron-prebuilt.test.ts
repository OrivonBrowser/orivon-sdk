// An app whose `electron.main` names the file its own build wrote, already bundled: it goes through the same bundling as source
// does, and the config that built it is never run, since everything that config replaces is in the file already.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import * as words from '../src/words.ts'
import { SHIM_BOOTS } from './electron-support.ts'
import { partsOf, runBundle, said } from './electron-parts-support.ts'
import { projectOf } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

/** A main process as a bundler writes it: one function, the app's constants written in, its modules asked for with `require`. */
const BUILT_MAIN = [
  '(() => {',
  '  "use strict";',
  '  var __webpack_require__ = {};',
  '  const external_electron = require("electron");',
  '  const external_path = require("path");',
  '  const label = "Toy";',
  '  external_electron.app.whenReady().then(() => {',
  '    globalThis.__started = [label, "production", external_path.join(__dirname, "index.html"), new Set(__ALLOWED_PATHS__).size];',
  '  });',
  '})();',
  ''
].join('\n')

const TRAP = "require('node:fs').writeFileSync(require('node:path').join(__dirname, 'config-ran.txt'), 'ran')\nthrow new Error('the config was run')\n"

describe.skipIf(!SHIM_BOOTS)('an app whose electron.main is the file its own build wrote', () => {
  const APP = {
    'package.json': JSON.stringify({ name: 'built-app', version: '1.0.0', main: './dist/main.js', scripts: { pack: 'webpack --config webpack.main.config.js' } }),
    'orivon.json': JSON.stringify({ electron: { main: 'dist/main.js', page: 'dist/index.html' } }),
    'webpack.main.config.js': `${TRAP}module.exports = { entry: { main: './src/main.js' } }\n`,
    'src/main.js': "throw new Error('the source is not what is bundled')\n",
    'dist/main.js': BUILT_MAIN,
    'dist/index.html': '<!doctype html>\n<title>App</title>\n'
  }

  it('is bundled over the one runtime as source is, with its modules asked of the runtime and its folder the built one', async () => {
    const project = projectOf(APP)
    const made = await partsOf(project)
    expect(said(made.findings, 'problem')).toEqual([])
    expect(made.parts?.main.format).toBe('iife')
    // The context carrier is a module of the shim's inside the bundle.
    expect(made.inputs.filter((file) => !file.replaceAll('\\', '/').endsWith('/async-context/carrier.ts'))).toEqual([join(project.dir, 'dist/main.js')])
    const text = made.text('main')
    expect(text).toContain('globalThis.__orivonElectron.runtime.require("electron")')
    const ran = runBundle(text, { electron: { app: { whenReady: () => ({ then: (start: () => void) => { start() } }) } } })
    expect(ran['__started']).toEqual(['Toy', 'production', '/app/dist/index.html', 0])
  })

  it('never runs the config that built it, and still gives a name the build left free a value', async () => {
    const project = projectOf(APP)
    const made = await partsOf(project)
    expect(existsSync(join(project.dir, 'config-ran.txt'))).toBe(false)
    expect(made.findings).toEqual([{ level: 'warning', file: 'dist/main.js:8', what: words.electronFreeName('__ALLOWED_PATHS__') }])
  })
})
