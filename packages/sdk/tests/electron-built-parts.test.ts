// An Electron app whose `orivon.json` names files its own build writes as the main process and the preload, with the real shim.
// In a folder where that build has never run they are missing until it has, which is no problem: the build runs, and they are
// bundled where it wrote them. One the build leaves missing is the problem it is in an app with no build, by name, said once the
// build has run; an app with no build of its own is told before anything is made. `start` with a dev server of the page runs that
// build once, only when a part is missing.
import { dirname } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { AdapterFailure } from '../src/adapters/failure.ts'
import { electronAdapter } from '../src/electron/adapter.ts'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { ENV, start } from './dev-site-support.ts'
import { DEV_TOY, startDevToy } from './electron-dev-support.ts'
import { SHIM_BOOTS, filesIn, toyProject, unhashed } from './electron-support.ts'
import { SHIM, contextOf, projectOf } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const MAIN = "const { app, BrowserWindow } = require('electron')\nconst path = require('node:path')\napp.whenReady().then(() => { new BrowserWindow({ webPreferences: { preload: path.join(__dirname, 'preload.js') } }).loadFile('dist/index.html') })\n"
const PRELOAD = "const { contextBridge } = require('electron')\ncontextBridge.exposeInMainWorld('api', { name: 'built' })\n"
const PAGE = '<!doctype html>\n<title>App</title>\n<script src="page.js"></script>\n'

/** The app's own build as a script: it writes each of `written`, a file's path and its text. */
const buildOf = (written: Readonly<Record<string, string>>): string => [
  "const fs = require('node:fs')",
  "const path = require('node:path')",
  `for (const [file, text] of Object.entries(${JSON.stringify(written)})) {`,
  '  fs.mkdirSync(path.dirname(file), { recursive: true })',
  '  fs.writeFileSync(file, text)',
  '}',
  ''
].join('\n')

const BUILT = { 'build/main.js': MAIN, 'build/preload.js': PRELOAD, 'dist/index.html': PAGE, 'dist/page.js': "document.title = 'built'\n" }

/** An app that holds none of the files `orivon.json` names: `written` is what its build writes. */
const appOf = (written: Readonly<Record<string, string>>, electron: Readonly<Record<string, unknown>> = {}): Record<string, string> => ({
  'package.json': JSON.stringify({ name: 'built-parts', version: '1.0.0', main: 'build/main.js' }),
  'orivon.json': JSON.stringify({ electron: { main: 'build/main.js', preload: 'build/preload.js', page: 'dist/index.html', build: 'node build.js', ...electron } }),
  'build.js': buildOf(written)
})

const PARTS = ['orivon-electron/boot.<hash>.js', 'orivon-electron/main.<hash>.js', 'orivon-electron/preload.<hash>.js', 'orivon-electron/runtime.<hash>.js']
const noSource = (key: words.ElectronPart, path: string): unknown => ({ level: 'problem', file: 'orivon.json', what: words.electronNoSource(key, path) })

describe.skipIf(!SHIM_BOOTS)('an Electron app whose main process and preload its own build writes, with a shim that has the Electron boot', () => {
  it('is built in a folder where that build has never run: the build first, then the parts bundled where it wrote them', async () => {
    const project = projectOf(appOf(BUILT))
    const lines: string[] = []
    const { rawDir } = await electronAdapter.build(contextOf(project, 'build', lines))
    expect(lines).toEqual([words.buildRunning('node build.js'), words.electronAssembled(1, true, 0)])
    expect(filesIn(rawDir).map(unhashed)).toEqual(['index.html', ...PARTS, 'page.js'])
  })

  it('stops at each part the build left missing, by name, once the build has run', async () => {
    const { 'build/preload.js': _preload, ...rest } = BUILT
    const project = projectOf(appOf(rest, { processes: ['build/worker.js'] }))
    const lines: string[] = []
    const failed = await electronAdapter.build(contextOf(project, 'build', lines)).catch((error: unknown) => error)
    expect(failed).toBeInstanceOf(AdapterFailure)
    expect((failed as AdapterFailure).findings).toEqual([noSource('preload', 'build/preload.js'), noSource('processes', 'build/worker.js')])
    expect(lines, 'the build ran before anything was said to be missing').toEqual([words.buildRunning('node build.js')])
  })

  it('stops before anything is made where the app has no build of its own to write the part', async () => {
    const { build: _build, ...electron } = { main: 'build/main.js', page: 'index.html', build: undefined }
    const project = projectOf({ 'package.json': JSON.stringify({ name: 'no-build', version: '1.0.0', main: 'build/main.js' }), 'orivon.json': JSON.stringify({ electron }), 'index.html': PAGE })
    const lines: string[] = []
    const failed = await electronAdapter.build(contextOf(project, 'build', lines)).catch((error: unknown) => error)
    expect((failed as AdapterFailure).findings).toEqual([noSource('main', 'build/main.js')])
    expect(lines).toEqual([])
  })

  it('orivon-sdk build writes the same site the first time and the second, and orivon-sdk start serves it', async () => {
    const env = { PATH: dirname(process.execPath), ORIVON_SHIM_ROOT: SHIM }
    const hashOf = (out: readonly string[]): string | undefined => out.map((line) => /sha256:[0-9a-f]{64}/.exec(line)?.[0]).find((found) => found !== undefined)
    const project = projectOf(appOf(BUILT))
    const first = await run(project.dir, env, 'build')
    const second = await run(project.dir, env, 'build')
    expect([first.code, second.code], [...first.out, ...first.err].join(' | ')).toEqual([0, 0])
    expect(first.out, 'the support report reads the main process the build wrote').toContainEqual(expect.stringMatching(/electron\.BrowserWindow +build\/main\.js:3 /))
    expect(second.out).toEqual(first.out)
    expect(hashOf(first.out)).toBeDefined()
    expect(hashOf(second.out)).toBe(hashOf(first.out))

    const fresh = projectOf(appOf(BUILT))
    const started = await start(fresh.dir, [], {}, { env: { ...ENV, ORIVON_SHIM_ROOT: SHIM } })
    await Promise.race([started.line((line) => line.startsWith('Web3site ready')), started.done.then((code) => { throw new Error(`start ended with ${String(code)}: ${started.out.join(' | ')}`) })])
    expect((await fetch(`http://127.0.0.1:${String(started.port)}/`)).status).toBe(200)
    expect(await started.stop()).toBe(0)
  })

  it('start with a dev server of the page runs the build once where it writes a part, and starts nothing where the part is still missing', async () => {
    const copied = "require('node:fs').mkdirSync('build', { recursive: true }); require('node:fs').copyFileSync('main.js', 'build/main.js')"
    const electron = { main: 'build/main.js', preload: 'preload.js', page: 'index.html', start: 'node dev-server.js' }
    const { run } = await startDevToy({ 'orivon.json': JSON.stringify({ electron: { ...electron, build: `node -e "${copied}"` } }) })
    expect(run.out.filter((line) => line.startsWith('> ')), 'the build ran once, before the dev server').toEqual([words.buildRunning(`node -e "${copied}"`), words.buildRunning('node dev-server.js')])
    expect(run.out, 'what is said is read from the main process the build wrote').toContainEqual(expect.stringMatching(/^ {2}fs +keep files in a private folder +build\/main\.js:2$/))
    expect(await run.stop()).toBe(0)

    const project = toyProject({ ...DEV_TOY, 'orivon.json': JSON.stringify({ electron: { ...electron, build: 'node -e ""' } }) })
    const ended = await start(project.dir, [], {}, { env: { ...ENV, ORIVON_SHIM_ROOT: SHIM } })
    expect(await ended.done).toBe(1)
    expect(ended.out).toContain(words.findingLine({ level: 'problem', file: 'orivon.json', what: words.electronNoSource('main', 'build/main.js') }))
  })
})
