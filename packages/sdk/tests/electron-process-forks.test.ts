// A process an Electron app's main process starts with `utilityProcess.fork` must be a file `electron.processes` lists: in
// Orivon the start throws for any other, and `build` exits 0 without a word. `build` names the line of each fork whose file
// the key does not list, and the key to add; a path the code builds as it runs is said only where no process is listed.
import { dirname } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { forkFindings, unlistedForks } from '../src/electron/process-forks.ts'
import type { ElectronSettings, Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { writeFolder } from './docs-pages-support.ts'
import { SHIM_BOOTS } from './electron-support.ts'
import { SHIM, projectOf } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const PAGE = '<!doctype html>\n<title>App</title>\n'
const lines = (...rows: string[]): string => `${rows.join('\n')}\n`

const appFiles = (files: Readonly<Record<string, string>>, packaged = 'main.js'): Record<string, string> =>
  ({ 'package.json': JSON.stringify({ name: 'forks', version: '1.0.0', main: packaged, devDependencies: { electron: '43.4.0' } }), 'index.html': PAGE, ...files })

const app = (files: Readonly<Record<string, string>>, electron: Partial<ElectronSettings> = {}, packaged = 'main.js'): Project =>
  projectOf({ ...appFiles(files, packaged), 'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'index.html', ...electron } }) })

/** `path file:line` of each fork the app has that its processes do not list; `path` is `?` for one the code builds as it runs. */
const unlisted = (files: Readonly<Record<string, string>>, electron: Partial<ElectronSettings> = {}, packaged = 'main.js'): string[] => {
  const project = app(files, electron, packaged)
  return unlistedForks(project, project.settings.electron as ElectronSettings).map((fork) => `${fork.path ?? '?'} ${fork.file}:${String(fork.line)}`)
}

const HEAD = ["const { app, utilityProcess } = require('electron')", "const path = require('node:path')"]

describe('a process main starts that electron.processes does not list', () => {
  it('names the fork of a file the key does not list, by its path from the app\'s folder, at the line of the fork', () => {
    const main = lines(...HEAD, "utilityProcess.fork(path.join(__dirname, 'jobs/sync.js'))", "utilityProcess.fork(path.join(app.getAppPath(), 'server.js'))")
    expect(unlisted({ 'main.js': main })).toEqual(['jobs/sync.js main.js:3', 'server.js main.js:4'])
    expect(unlisted({ 'main.js': main }, { processes: ['jobs/sync.js'] })).toEqual(['server.js main.js:4'])
  })

  it('names nothing for a file the key lists: by its path, with a script extension the build changes, or in main\'s folder', () => {
    const main = lines(...HEAD, "utilityProcess.fork(path.join(__dirname, 'jobs/sync.js'))", "utilityProcess.fork(path.join(app.getAppPath(), 'server.js'))")
    expect(unlisted({ 'main.js': main }, { processes: ['jobs/sync.ts', 'server.ts'] })).toEqual([])
    const bundled = lines(...HEAD, "utilityProcess.fork(path.join(__dirname, 'sync.js'))")
    const files = { 'src/main/index.js': bundled, 'src/workers/sync.ts': '' }
    expect(unlisted(files, { main: 'src/main/index.js', processes: ['src/workers/sync.ts'] }, 'dist/main.js')).toEqual([])
    expect(unlisted(files, { main: 'src/main/index.js', processes: ['src/workers/other.ts'] }, 'dist/main.js')).toEqual(['dist/sync.js src/main/index.js:3'])
  })

  it('reads the path through a constant, a template and the production side of NODE_ENV, as a read of a file is read', () => {
    const main = lines(
      ...HEAD,
      "const NAME = 'jobs/sync.js'",
      'utilityProcess.fork(`${__dirname}/${NAME}`)',
      "utilityProcess.fork(process.env.NODE_ENV === 'production' ? path.join(__dirname, 'prod.js') : path.join(__dirname, '../dev/other.js'))"
    )
    expect(unlisted({ 'main.js': main })).toEqual(['jobs/sync.js main.js:4', 'prod.js main.js:5'])
  })

  it('says a path built as the app runs only where no process is listed, naming the line', () => {
    const main = lines(...HEAD, 'utilityProcess.fork(path.join(__dirname, process.argv[2]))')
    expect(unlisted({ 'main.js': main })).toEqual(['? main.js:3'])
    expect(unlisted({ 'main.js': main }, { processes: ['jobs/sync.js'] })).toEqual([])
  })

  it('says nothing of a path outside the app\'s folder, of a fork from a package, or of a child_process fork', () => {
    const main = lines(
      ...HEAD,
      "const { fork } = require('node:child_process')",
      "require('forker')",
      "utilityProcess.fork(path.join(__dirname, '..', 'outside.js'))",
      "fork(path.join(__dirname, 'child.js'))"
    )
    const forker = "const { utilityProcess } = require('electron')\nutilityProcess.fork(require('node:path').join(__dirname, 'own.js'))\n"
    const files = { 'main.js': main, 'node_modules/forker/package.json': '{ "name": "forker", "main": "index.js" }', 'node_modules/forker/index.js': forker }
    expect(unlisted(files, { processes: ['jobs/other.js'] })).toEqual([])
  })

  it('reads a fork in the preload and in a process as well as in main', () => {
    const fork = (file: string): string => lines("const { utilityProcess } = require('electron')", `utilityProcess.fork(require('node:path').join(__dirname, '${file}'))`)
    const files = { 'main.js': "require('electron')\n", 'preload.js': fork('a.js'), 'jobs/worker.js': fork('b.js') }
    expect(unlisted(files, { preload: 'preload.js', processes: ['jobs/worker.js'] })).toEqual(['jobs/b.js jobs/worker.js:2', 'a.js preload.js:2'])
  })
})

describe('what build prints of them', () => {
  const MAIN = lines(
    "const { app, BrowserWindow, utilityProcess } = require('electron')",
    "const path = require('node:path')",
    "app.whenReady().then(() => { utilityProcess.fork(path.join(__dirname, 'jobs/sync.js')); new BrowserWindow().loadFile('index.html') })"
  )
  const said = words.findingLine({ level: 'warning', file: 'main.js:3', what: words.electronUnlistedFork('jobs/sync.js') })

  it.skipIf(!SHIM_BOOTS)('says it once as a warning at the fork, names the key, and builds; the listed file is not named', async () => {
    const files = { 'main.js': MAIN, 'jobs/sync.js': "console.log('sync')\n" }
    const { dir } = app(files)
    const ran = await run(dir, { PATH: dirname(process.execPath), ORIVON_SHIM_ROOT: SHIM }, 'build')
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(ran.out.filter((line) => line === said)).toHaveLength(1)
    expect(said).toContain('electron.processes')
    const listed = app(files, { processes: ['jobs/sync.js'] })
    expect((await run(listed.dir, { PATH: dirname(process.execPath), ORIVON_SHIM_ROOT: SHIM }, 'build')).out).not.toContain(said)
  })

  it('words a fork it cannot read as a warning at its line, and one it can as a warning that names the file', () => {
    expect(forkFindings([{ path: null, file: 'main.js', line: 3 }, { path: 'jobs/sync.js', file: 'jobs.js', line: 9 }])).toEqual([
      { level: 'warning', file: 'main.js:3', what: words.electronForkUnread },
      { level: 'warning', file: 'jobs.js:9', what: words.electronUnlistedFork('jobs/sync.js') }
    ])
    expect(words.electronForkUnread).toContain('electron.processes')
  })
})
