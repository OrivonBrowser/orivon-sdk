// A package whose load of a native addon would stop an Electron app as it starts is given a stub, so the app starts and only
// a use of the addon throws; a package with a way of its own for a missing addon still gets the throw. Bundled with the real
// bundler and shim, and run. The packages are shaped as usb, bufferutil and secp256k1 load theirs.
import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { fatalLoads } from '../src/electron/addon-fatal.ts'
import * as words from '../src/words.ts'
import { app } from './electron-imports-support.ts'
import { SHIM_BOOTS } from './electron-support.ts'
import { partsOf, runBundle, said } from './electron-parts-support.ts'
import { folder, projectOf } from './own-bundler-support.ts'
import { writeFiles } from './bundle-fixtures.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const pkg = (name: string, main: string): Record<string, string> => ({
  [`node_modules/${name}/package.json`]: JSON.stringify({ name, version: '1.0.0', main: 'index.js' }),
  [`node_modules/${name}/index.js`]: main
})

const LOADER = pkg('node-gyp-build', "module.exports = () => { throw new Error('the real loader') }\n")
const USB = pkg('usbish', [
  "const EventEmitter = require('events')",
  "const usb = require('node-gyp-build')(__dirname)",
  "if (usb.INIT_ERROR) console.warn('init')",
  'Object.setPrototypeOf(usb, EventEmitter.prototype)',
  "Object.defineProperty(usb.Device.prototype, 'label', { get: () => 'device', configurable: true })",
  'class Wrapped extends usb.Endpoint {}',
  'usb.Wrapped = Wrapped',
  'module.exports = usb',
  ''
].join('\n'))
const BUFFER = pkg('bufferish', "try { module.exports = require('node-gyp-build')(__dirname) } catch (e) { module.exports = { way: 'plain' } }\n")
const SECP = {
  ...pkg('secpish', "try { module.exports = require('./bindings') } catch (e) { module.exports = { way: 'elliptic' } }\n"),
  'node_modules/secpish/bindings.js': "module.exports = require('node-gyp-build')(__dirname)\n"
}

const MAIN = [
  "const usb = require('usbish')",
  "const buffer = require('bufferish')",
  "const secp = require('secpish')",
  'let heard',
  "usb.on('attach', (what) => { heard = what })",
  "usb.emit('attach', 'one')",
  'const used = (call) => { try { call() } catch (error) { return error.message } }',
  'globalThis.__result = {',
  '  heard,',
  '  same: usb.Device === usb.Device && usb.Device.prototype === usb.Device.prototype,',
  '  instance: ({}) instanceof usb.Device,',
  '  type: typeof usb.getDeviceList,',
  '  keys: Object.keys(usb.Device),',
  '  then: usb.then,',
  '  json: JSON.stringify({ device: usb.Device }),',
  '  call: used(() => usb.getDeviceList()),',
  '  made: used(() => new usb.Wrapped()),',
  '  buffer: buffer.way,',
  '  secp: secp.way',
  '}',
  ''
].join('\n')

describe.skipIf(!SHIM_BOOTS)('a package that loads a native addon as the app starts', () => {
  it('is given a stub that loads and throws when used, and a package that catches the throw still catches it', async () => {
    const made = await partsOf(projectOf(app(MAIN, { ...LOADER, ...USB, ...BUFFER, ...SECP })))
    expect(said(made.findings, 'problem')).toEqual([])
    const result = JSON.parse(JSON.stringify(runBundle(made.text('main'), { events: EventEmitter })['__result'])) as Record<string, string>
    const { call, made: constructed, ...rest } = result
    expect(rest).toEqual({ heard: 'one', same: true, instance: false, type: 'function', keys: [], json: '{}', buffer: 'plain', secp: 'elliptic' })
    for (const message of [call, constructed]) expect(message).toContain(`${words.electronAddonAsked}: usbish: `)
    const warned = said(made.findings, 'warning').map((one) => `${one.file} ${one.what}`).filter((one) => one.includes('node-gyp-build'))
    expect(warned).toEqual([
      `node_modules/bufferish/index.js:1 ${words.electronAddonLoader('node-gyp-build')}`,
      `node_modules/secpish/bindings.js:1 ${words.electronAddonLoader('node-gyp-build')}`,
      `node_modules/usbish/index.js:2 ${words.electronAddonStubbed('node-gyp-build')}`
    ])
  })
})

describe('which loads of an addon stop an app as it starts', () => {
  const verdict = (files: Record<string, string>, edges: [string, string, string][]): string[] => {
    const root = folder()
    writeFiles(root, files)
    const at = (file: string): string => `${root}/${file}`
    return fatalLoads(edges.map(([from, to, specifier]) => ({ from: at(from), to: at(to), specifier })), [at('main.js')], ['bindings']).map((file) => file.slice(root.length + 1))
  }
  const ADDON = "module.exports = require('bindings')('x')\n"
  const through = (main: string): string[] => verdict({ 'main.js': main, 'a.js': ADDON }, [['main.js', 'a.js', './a']])

  it.each([
    ['a require at the top', "require('./a')\n"],
    ['an import', "import './a'\n"]
  ])('is one reached by %s', (_name, main) => {
    expect(through(main)).toEqual(['a.js'])
  })

  it.each([
    ['inside a try', "try { require('./a') } catch {}\n"],
    ['inside a function', "function later () { require('./a') }\n"],
    ['by an import() with a catch', "import('./a').catch(() => {})\n"],
    ['at the top and also in a try', "require('./a')\ntry { require('./a') } catch {}\n"]
  ])('is not one reached %s', (_name, main) => {
    expect(through(main)).toEqual([])
  })

  it.each([
    ['inside a function', "const load = require('bindings')\nexports.open = () => load('x')\n"],
    ['inside a try', "let found\ntry { found = require('bindings')('x') } catch {}\n"]
  ])('is not one whose call stands %s', (_name, code) => {
    expect(verdict({ 'main.js': "require('./a')\n", 'a.js': code }, [['main.js', 'a.js', './a']])).toEqual([])
  })

  it('is one that calls the loader under the name it holds it by', () => {
    expect(verdict({ 'main.js': "require('./a')\n", 'a.js': "import load from 'bindings'\nload('x')\n" }, [['main.js', 'a.js', './a']])).toEqual(['a.js'])
  })
})
