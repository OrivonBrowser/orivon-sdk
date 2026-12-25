// `init` in an Electron app reads the app's own files only: main and the files it imports are read once each, and no file of
// a package main imports is read, by the SDK or by TypeScript's resolver. Every read of a file is recorded here.
import { readFileSync } from 'node:fs'
import { sep } from 'node:path'
import ts from 'typescript'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { main } from '../src/main.ts'
import type { Io } from '../src/main.ts'
import { writeFolder } from './docs-pages-support.ts'
import { withoutInvite } from './init-invite-support.ts'

const reads = vi.hoisted(() => [] as string[])

vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs')>()
  const readFileSync = ((path: Parameters<typeof real.readFileSync>[0], ...rest: unknown[]) => {
    reads.push(String(path))
    return (real.readFileSync as (...args: unknown[]) => unknown)(path, ...rest)
  }) as typeof real.readFileSync
  return { ...real, default: { ...real, readFileSync }, readFileSync }
})

const STORE = [
  "const { ipcMain } = require('electron')",
  "ipcMain.handle('store:get', () => ({}))",
  "ipcMain.handle('store:set', () => undefined)",
  'module.exports = { get: () => ({}) }',
  ''
].join('\n')

/** An Electron app whose main imports a file of its own and a package that holds handlers of its own. */
const APP: Readonly<Record<string, string>> = {
  'package.json': JSON.stringify({ name: 'own-app', version: '1.0.0', main: 'main.js', devDependencies: { electron: '43.4.0' }, dependencies: { 'app-store': '1.0.0' } }),
  'main.js': [
    "const { app, BrowserWindow, ipcMain } = require('electron')",
    "const store = require('app-store')",
    "const { open } = require('./window.js')",
    "ipcMain.handle('notes:get', () => store.get())",
    'app.whenReady().then(() => open(BrowserWindow))',
    ''
  ].join('\n'),
  'window.js': "exports.open = (Window) => new Window({}).loadFile('index.html')\n",
  'index.html': '<!doctype html>\n',
  'node_modules/app-store/package.json': JSON.stringify({ name: 'app-store', version: '1.0.0', main: 'index.js' }),
  'node_modules/app-store/index.js': STORE
}

describe('init in an Electron app', () => {
  let typescriptReads: { mock: { calls: unknown[][] } }
  beforeEach(() => { typescriptReads = vi.spyOn(ts.sys, 'readFile') })
  afterEach(() => { vi.restoreAllMocks() })

  it('reads no file of a package main imports, and each file of the app once', async () => {
    const root = writeFolder(APP)
    reads.splice(0)
    const out: string[] = []
    const io: Io = { cwd: root, env: { PATH: '/nonexistent' }, out: (line) => out.push(line), err: (line) => out.push(line) }
    expect(await main(['init'], io)).toBe(0)
    // With `/` between folders: TypeScript names a file so on Windows too, where the SDK reads it by the system's own separator.
    const slashed = (path: string): string => path.split(sep).join('/')
    const all = [...reads, ...typescriptReads.mock.calls.map((call) => String(call[0]))].map(slashed).filter((path) => path.startsWith(slashed(root)))
    expect(all.filter((path) => path.includes('/node_modules/'))).toEqual([])
    expect(all.filter((path) => path.endsWith('/main.js') || path.endsWith('/window.js')).sort()).toEqual([`${slashed(root)}/main.js`, `${slashed(root)}/window.js`])
    expect(out.find((line) => line.startsWith('  main'))?.trim().split(/ {3,}/)).toEqual(['main', 'main.js', '1 ipcMain handler'])
    expect(withoutInvite(JSON.parse(readFileSync(`${root}/orivon.json`, 'utf8')) as Record<string, unknown>)).toEqual({ electron: { main: 'main.js', page: 'index.html' } })
  })
})
