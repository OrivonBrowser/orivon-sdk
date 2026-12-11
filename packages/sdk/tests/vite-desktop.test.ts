// The desktop option of the Vite plugin, `orivon({ desktop: true })`: a Node built-in and `electron` become modules that ask for
// the real one when the page runs. The texts it gives Vite are written to files here and imported by Node, with a stand-in for
// what answers in each place: the page's own `require` on the desktop, the shim's runtime in Orivon.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { orivon } from '../src/adapters/vite-plugin.ts'
import type { OrivonPlugin } from '../src/adapters/vite-plugin.ts'
import { folderOf, smallShim } from './adapter-support.ts'

/** The small shim with the two tables of names the real one ships: what each Node module and `electron` export. */
function namedShim (): string {
  const shim = smallShim()
  mkdirSync(join(shim, 'src/shim-electron/generated'), { recursive: true })
  mkdirSync(join(shim, 'src/shim'), { recursive: true })
  writeFileSync(join(shim, 'src/shim/node-builtin-exports.generated.json'), JSON.stringify({ nodeVersion: '24.11.1', modules: { fs: { functions: ['readFileSync', 'writeFileSync'], data: ['constants'] }, 'fs/promises': { functions: ['readFile'], data: [] }, http: { functions: ['createServer'], data: ['default', 'delete'] } } }))
  writeFileSync(join(shim, 'src/shim-electron/generated/electron-exports.json'), JSON.stringify({ electronVersion: '44.9.3', exports: [{ name: 'dialog', process: ['main'] }, { name: 'clipboard', process: ['main'] }, { name: 'ipcRenderer', process: ['renderer'] }, { name: 'shell', process: ['main', 'renderer'] }] }))
  return shim
}

const shim = namedShim()
const SERVER = { environment: { config: { consumer: 'server' } } }
const idOf = (plugin: OrivonPlugin, source: string): string => plugin.resolveId.call(undefined, source, '/site/src/App.tsx', {}) as string
const textOf = (plugin: OrivonPlugin, source: string): string => plugin.load?.call(undefined, idOf(plugin, source)) as string

/** The module the plugin gives for `source`, imported by Node: each module it imports in turn is written beside it. */
async function imported (plugin: OrivonPlugin, source: string): Promise<Record<string, unknown>> {
  const folder = folderOf({})
  const files = new Map<string, string>()
  const write = (id: string): string => {
    const known = files.get(id)
    if (known !== undefined) return known
    const file = `module-${String(files.size)}.mjs`
    files.set(id, file)
    const text = plugin.load?.call(undefined, id)
    if (typeof text !== 'string') throw new Error(`the plugin loads nothing for ${JSON.stringify(id)}`)
    writeFileSync(join(folder, file), text.replace(/ from ("(?:[^"\\]|\\.)*")/g, (_whole, spelled: string) => ` from './${write(plugin.resolveId.call(undefined, JSON.parse(spelled) as string, id, {}) as string)}'`))
    return file
  }
  return await import(pathToFileURL(join(folder, write(idOf(plugin, source)))).href) as Record<string, unknown>
}

type Asked = (name: string) => unknown
const holder = globalThis as { require?: Asked, __orivonElectron?: { runtime: { require: Asked } } }

describe('the desktop option of the Vite plugin', () => {
  afterEach(() => {
    delete holder.require
    delete holder.__orivonElectron
  })

  it('gives a Node built-in and electron a module of its own, which is no file, and leaves every other name alone', () => {
    const plugin = orivon({ shim, desktop: true })
    for (const source of ['node:fs', 'fs/promises', 'electron', '@electron/remote']) {
      expect(idOf(plugin, source), source).toMatch(/^\0/)
      expect(idOf(plugin, source), source).not.toContain(shim)
      expect(textOf(plugin, source), source).toContain(JSON.stringify(source))
    }
    expect(idOf(plugin, './local.ts')).toBeNull()
    expect(idOf(plugin, 'left-pad')).toBeNull()
    expect(plugin.load?.call(undefined, '/site/src/App.tsx')).toBeNull()
    expect(orivon({ shim }).load, 'a plugin without the option loads nothing itself').toBeUndefined()
  })

  it('leaves code that runs on a server as it was: Node has its modules, and electron its stand-in', () => {
    const plugin = orivon({ shim, desktop: true })
    expect(plugin.resolveId.call(undefined, 'node:fs', '/site/src/entry-server.ts', { ssr: true })).toBeNull()
    expect(plugin.resolveId.call(SERVER, 'electron', '/site/src/entry-server.ts', {})).toBe(join(shim, 'dist/ssr/electron.cjs'))
  })

  it('still stops on a built-in the shim has no module for: the page is built once for both places', () => {
    const plugin = orivon({ shim, desktop: true })
    expect(() => plugin.resolveId.call(undefined, 'node:cluster', '/site/src/App.tsx', {})).toThrow("'node:cluster' is a Node builtin")
  })

  it('exports each name the shim\'s table gives the module, each one a call marked pure so an unused one is dropped', () => {
    const plugin = orivon({ shim, desktop: true })
    const fs = textOf(plugin, 'node:fs')
    expect(fs.match(/^export const (\w+) = \/\* @__PURE__ \*\/ /gm)?.map((line) => line.split(' ')[2])).toEqual(['constants', 'readFileSync', 'writeFileSync'])
    expect(fs).toMatch(/^export default /m)
    // A name no `export const` can take is reached through the default export alone.
    expect(textOf(plugin, 'http')).not.toMatch(/export const (?:default|delete)\b/)
    expect(textOf(plugin, 'electron').match(/^export const (\w+)/gm)?.map((line) => line.split(' ')[2])).toEqual(['clipboard', 'dialog', 'ipcRenderer', 'shell'])
    // The table has no names for this one: it is its default export alone.
    expect(textOf(plugin, 'node:path')).not.toMatch(/^export const /m)
  })

  it('asks the page\'s own require on the desktop, for the name as the code wrote it', async () => {
    const asked: string[] = []
    const real = { readFile: () => 'read', other: 1 }
    holder.require = (name) => { asked.push(name); return real }
    const module = await imported(orivon({ shim, desktop: true }), 'node:fs/promises')
    expect(asked).toEqual(['node:fs/promises'])
    expect(module['default']).toBe(real)
    expect(module['readFile']).toBe(real.readFile)
  })

  it('asks the shim\'s runtime in Orivon, before any require the page has', async () => {
    const real = { readFileSync: () => 'shim' }
    holder.require = () => { throw new Error('the page\'s own require was asked') }
    holder.__orivonElectron = { runtime: { require: (name) => (name === 'fs' ? real : undefined) } }
    const module = await imported(orivon({ shim, desktop: true }), 'fs')
    expect(module['readFileSync']).toBe(real.readFileSync)
    expect(module['constants']).toBeUndefined()
  })

  it('reaches a module Electron keeps for the main process through @electron/remote, and asks for that only when it must', async () => {
    const asked: string[] = []
    const renderer = { ipcRenderer: { own: true }, shell: { own: true } }
    const remote = { dialog: { remote: true }, clipboard: { remote: true }, shell: { remote: true } }
    holder.require = (name) => { asked.push(name); return name === 'electron' ? renderer : name === '@electron/remote' ? remote : undefined }
    const module = await imported(orivon({ shim, desktop: true }), 'electron')
    expect([module['ipcRenderer'], module['shell'], module['dialog'], module['clipboard']]).toEqual([renderer.ipcRenderer, renderer.shell, remote.dialog, remote.clipboard])
    expect(asked).toEqual(['electron', '@electron/remote'])
    const whole = module['default'] as Record<string, unknown>
    expect(Object.keys(whole)).toEqual(['clipboard', 'dialog', 'ipcRenderer', 'shell'])
    expect([whole['dialog'], whole['ipcRenderer']]).toEqual([remote.dialog, renderer.ipcRenderer])
  })

  it('asks nothing of @electron/remote where electron has every name: in Orivon', async () => {
    const asked: string[] = []
    const all = { dialog: {}, clipboard: {}, ipcRenderer: {}, shell: {} }
    holder.__orivonElectron = { runtime: { require: (name) => { asked.push(name); return all } } }
    const module = await imported(orivon({ shim, desktop: true }), 'electron')
    expect(module['dialog']).toBe(all.dialog)
    expect(asked).toEqual(['electron'])
  })

  it('does the work in a configuration that holds a plain orivon() before it, which then does nothing', async () => {
    const plain = orivon({ shim })
    const desktop = orivon({ shim, desktop: true })
    const config = { plugins: [plain, [desktop]] }
    await plain.config?.(config)
    await desktop.config?.(config)
    expect(plain.resolveId.call(undefined, 'node:fs', '/site/src/App.tsx', {})).toBeNull()
    expect(idOf(desktop, 'node:fs')).toMatch(/^\0/)
    expect(textOf(desktop, 'node:fs')).toContain('"node:fs"')
  })

  it('leaves a Web Worker on the shim\'s modules: a worker has no require on the desktop unless the app gives it one', async () => {
    const patch = await orivon({ shim, desktop: true }).config?.({ plugins: [] })
    const [worker] = patch?.worker.plugins() as OrivonPlugin[]
    expect(worker?.resolveId.call(undefined, 'node:fs', '/site/src/worker.ts', {})).toBe(join(shim, 'dist/node/fs.js'))
  })
})
