// What a bundle cannot hold, where a package of node_modules loads it and where the app's own file does: a native addon (a
// `.node` file, or one asked for through `bindings` or `node-gyp-build`) and a Node module the shim has none for. Inside a
// package each becomes a module that throws by name when it is required, said in a line, so a package that has another way goes
// on; in the app's own file a `.node` file and a missing Node module stop the build, in the bundler's words.
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import * as words from '../src/words.ts'
import { SHIM_BOOTS } from './electron-support.ts'
import { partsOf, runBundle, said } from './electron-parts-support.ts'
import { folder, projectOf } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const pkg = (name: string, index: string, more: Readonly<Record<string, string>> = {}): Record<string, string> => ({
  [`node_modules/${name}/package.json`]: JSON.stringify({ name, version: '1.0.0', main: 'index.js' }),
  [`node_modules/${name}/index.js`]: index,
  ...Object.fromEntries(Object.entries(more).map(([path, text]) => [`node_modules/${name}/${path}`, text]))
})

/** The two loaders as their packages are shaped: each finds the addon's file by a path it works out, which no bundler follows. */
const LOADERS = {
  ...pkg('node-gyp-build', "const path = require('path')\nfunction load (dir) { return require(path.join(dir, 'build/Release/addon.node')) }\nload.path = (dir) => path.join(dir, 'build/Release/addon.node')\nmodule.exports = load\n"),
  ...pkg('bindings', "const path = require('path')\nmodule.exports = function bindings (name) { return require(path.resolve('build/Release', name + '.node')) }\n")
}

const app = (main: string, packages: Readonly<Record<string, string>>): Record<string, string> => ({
  'package.json': JSON.stringify({ name: 'addon-app', version: '1.0.0', main: 'main.js' }),
  'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'index.html' } }),
  'index.html': '<!doctype html>\n<title>App</title>\n',
  'main.js': main,
  ...packages
})

describe.skipIf(!SHIM_BOOTS)('inside a package of node_modules', () => {
  const PACKAGES = {
    ...LOADERS,
    ...pkg('fast-thing', "try {\n  module.exports = require('node-gyp-build')(__dirname)\n} catch (error) {\n  module.exports = { fallback: true, why: error.message, code: error.code }\n}\n"),
    ...pkg('bound-thing', "let addon\ntry {\n  addon = require('bindings')('bound')\n} catch (error) {\n  addon = { fallback: true, why: error.message }\n}\nmodule.exports = addon\n"),
    ...pkg('raw-addon', "module.exports = require('./build/Release/raw.node')\n", { 'build/Release/raw.node': 'the bytes of an addon' }),
    ...pkg('uses-quic', "module.exports = require('node:quic')\n")
  }
  const MAIN = [
    "const fast = require('fast-thing')",
    "const bound = require('bound-thing')",
    'const attempt = (load) => { try { return load() } catch (error) { return { message: error.message, code: error.code } } }',
    "globalThis.__result = { fast, bound, raw: attempt(() => require('raw-addon')), workers: attempt(() => require('uses-quic')) }",
    ''
  ].join('\n')

  it('a native addon and a Node module the shim has none for are said in a line each, and the app is built', async () => {
    const made = await partsOf(projectOf(app(MAIN, PACKAGES)))
    expect(said(made.findings, 'problem')).toEqual([])
    expect(made.parts?.main.format).toBe('iife')
    expect(said(made.findings, 'warning')).toEqual([
      { file: 'node_modules/bound-thing/index.js:3', what: words.electronAddonLoader('bindings') },
      { file: 'node_modules/fast-thing/index.js:2', what: words.electronAddonLoader('node-gyp-build') },
      { file: 'node_modules/raw-addon/index.js:1', what: words.electronStandIn('addon', './build/Release/raw.node') },
      { file: 'node_modules/uses-quic/index.js:1', what: words.electronStandIn('builtin', 'node:quic') }
    ])
  })

  it('each throws by name when it is required, so a package that has another way takes it', async () => {
    const made = await partsOf(projectOf(app(MAIN, PACKAGES)))
    const text = made.text('main')
    expect(text, 'the loaders themselves are not in the bundle').not.toContain('build/Release/addon.node')
    const result = runBundle(text)['__result'] as Record<string, { fallback?: boolean, why?: string, code?: string, message?: string }>
    expect(result['fast']).toEqual({ fallback: true, why: `${words.electronAddonAsked}: /app/node_modules/fast-thing`, code: 'MODULE_NOT_FOUND' })
    expect(result['bound']).toEqual({ fallback: true, why: `${words.electronAddonAsked}: bound` })
    expect(result['raw']).toEqual({ message: "'raw-addon/build/Release/raw.node' is a native addon, which a bundle does not hold", code: 'MODULE_NOT_FOUND' })
    expect(result['workers']).toEqual({ message: "'node:quic' is a Node builtin the Orivon shim has no module for", code: 'MODULE_NOT_FOUND' })
  })
})

describe.skipIf(!SHIM_BOOTS)("in the app's own file", () => {
  it('a native addon stops the build, in the words of the bundler', async () => {
    const made = await partsOf(projectOf({ ...app("module.exports = require('./native/thing.node')\n", {}), 'native/thing.node': 'the bytes of an addon' }))
    expect(made.parts).toBeUndefined()
    expect(said(made.findings, 'problem')).toEqual([{ file: 'main.js:1', what: 'No loader is configured for ".node" files: native/thing.node' }])
  })

  it('a Node module the shim has none for stops the build, by name', async () => {
    const made = await partsOf(projectOf(app("const os = require('os')\nmodule.exports = require('node:quic')\n", {})))
    expect(made.parts).toBeUndefined()
    expect(said(made.findings, 'problem')).toEqual([{ file: 'main.js:2', what: "'node:quic' is a Node builtin the Orivon shim has no module for" }])
  })

  it('an addon asked for through a loader is said at the line that asks, and throws there when the app runs', async () => {
    const main = "let addon\ntry {\n  addon = require('bindings')('own')\n} catch (error) {\n  addon = error.message\n}\nglobalThis.__result = addon\n"
    const made = await partsOf(projectOf(app(main, LOADERS)))
    expect(said(made.findings, 'problem')).toEqual([])
    expect(said(made.findings, 'warning')).toEqual([{ file: 'main.js:3', what: words.electronAddonLoader('bindings') }])
    expect(runBundle(made.text('main'))['__result']).toBe(`${words.electronAddonAsked}: own`)
  })

  it('an addon asked for through a loader in a process is said at the line that asks, and throws there when the process runs, as in the main process', async () => {
    const worker = "let addon\ntry {\n  addon = require('bindings')('own')\n} catch (error) {\n  addon = error.message\n}\nglobalThis.__result = addon\n"
    const files = { ...app('\n', LOADERS), 'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'index.html', processes: ['worker.js'] } }), 'worker.js': worker }
    const made = await partsOf(projectOf(files))
    expect(said(made.findings, 'problem')).toEqual([])
    expect(said(made.findings, 'warning')).toEqual([{ file: 'worker.js:3', what: words.electronAddonLoader('bindings') }])
    expect(runBundle(made.processText('worker.js'))['__result']).toBe(`${words.electronAddonAsked}: own`)
  })
})

describe.skipIf(!SHIM_BOOTS)('an addon whose users give a browser a package of JavaScript in its place', () => {
  const NATIVE = pkg('sodium-native', "module.exports = require('node-gyp-build')(__dirname)\n")
  const SCRIPT = pkg('sodium-javascript', "module.exports = { answers: 'javascript' }\n")
  /** As `sodium-universal` is: it loads the addon, and its `browser` field, which no part that runs as Node reads, names the other. */
  const UNIVERSAL = {
    'node_modules/sodium-universal/package.json': JSON.stringify({ name: 'sodium-universal', version: '1.0.0', main: 'index.js', browser: { 'sodium-native': 'sodium-javascript' } }),
    'node_modules/sodium-universal/index.js': "module.exports = require('sodium-native')\n"
  }
  const MAIN = "const attempt = (load) => { try { return load().answers } catch (error) { return error.message } }\nglobalThis.__result = [attempt(() => require('sodium-universal')), attempt(() => require('sodium-native'))]\n"
  const SAID = words.electronAddonInJavaScript('sodium-native', 'sodium-javascript')

  it('is answered by it where the app has it installed, said at each line that loads the addon', async () => {
    const made = await partsOf(projectOf(app(MAIN, { ...LOADERS, ...NATIVE, ...SCRIPT, ...UNIVERSAL })))
    expect(said(made.findings, 'problem')).toEqual([])
    expect(runBundle(made.text('main'))['__result']).toEqual(['javascript', 'javascript'])
    expect(said(made.findings, 'warning')).toEqual([{ file: 'main.js:2', what: SAID }, { file: 'node_modules/sodium-universal/index.js:1', what: SAID }])
  })

  it('throws as any addon where it is not installed', async () => {
    const made = await partsOf(projectOf(app(MAIN, { ...LOADERS, ...NATIVE, ...UNIVERSAL })))
    const text = `${words.electronAddonAsked}: /app/node_modules/sodium-native`
    expect(runBundle(made.text('main'))['__result']).toEqual([text, text])
    expect(said(made.findings, 'warning')).toEqual([{ file: 'node_modules/sodium-native/index.js:1', what: words.electronAddonLoader('node-gyp-build') }])
  })

  it('is what a plugin gives where one answers it', async () => {
    const files = { ...app(MAIN, { ...LOADERS, ...NATIVE, ...SCRIPT, ...UNIVERSAL }), 'wasm/index.js': "module.exports = { answers: 'the plugin' }\n" }
    const project = projectOf(files)
    const made = await partsOf(project, folder(), false, { replace: { 'sodium-native': join(project.dir, 'wasm/index.js') } })
    expect(runBundle(made.text('main'))['__result']).toEqual(['the plugin', 'the plugin'])
    expect(said(made.findings, 'warning')).toEqual([])
  })
})
