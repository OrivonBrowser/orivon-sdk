// A file an Electron app's main process, preload or process reads from the app's own folder, by a path the code writes out,
// that `electron.files` does not list: `build` and `init` say so once, as a hint at the place that reads it, with the entry to
// add. Only a path that has one value and is a file of the project is said; a path built at run time, a file that is not
// there or one a package reads is not.
import { dirname } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { unlistedReads } from '../src/electron/file-reads.ts'
import type { ElectronSettings, Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { writeFolder } from './docs-pages-support.ts'
import { SHIM_BOOTS } from './electron-support.ts'
import { SHIM, projectOf } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const PAGE = '<!doctype html>\n<title>App</title>\n'
const lines = (...rows: string[]): string => `${rows.join('\n')}\n`

/** The files of an app whose package.json starts it from `packaged`, with `files` written over them. */
const appFiles = (files: Readonly<Record<string, string>>, packaged = 'main.js'): Record<string, string> =>
  ({ 'package.json': JSON.stringify({ name: 'reads', version: '1.0.0', main: packaged, devDependencies: { electron: '43.4.0' } }), 'index.html': PAGE, ...files })

/** That app with an `electron` block of `orivon.json`, whose main is `main.js` unless `electron` says otherwise. */
const app = (files: Readonly<Record<string, string>>, electron: Partial<ElectronSettings> = {}, packaged = 'main.js'): Project =>
  projectOf({ ...appFiles(files, packaged), 'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'index.html', ...electron } }) })

const unlisted = (files: Readonly<Record<string, string>>, electron: Partial<ElectronSettings> = {}, packaged = 'main.js'): string[] => {
  const project = app(files, electron, packaged)
  return unlistedReads(project, project.settings.electron as ElectronSettings).map((read) => `${read.path} ${read.file}:${String(read.line)}`)
}

const MAIN_READS = lines(
  "const fs = require('node:fs')",
  "const path = require('node:path')",
  "const { app } = require('electron')",
  "fs.readFileSync(path.join(__dirname, 'data', 'map.json'))",
  "fs.createReadStream(`${app.getAppPath()}/notes.txt`)",
  "fs.readFileSync(path.join(__dirname, 'data/map.json'), 'utf8')"
)

describe('what main, the preload and a process read from the app\'s folder', () => {
  it('names each file of the project once, at the first place that reads it, by __dirname and by the app\'s path', () => {
    expect(unlisted({ 'main.js': MAIN_READS, 'data/map.json': '[]', 'notes.txt': 'notes' })).toEqual(['data/map.json main.js:4', 'notes.txt main.js:5'])
  })

  it('says nothing of a file electron.files covers, by itself, by a folder above it or as the whole app', () => {
    const files = { 'main.js': MAIN_READS, 'data/map.json': '[]', 'notes.txt': 'notes' }
    expect(unlisted(files, { files: ['data/map.json', 'notes.txt'] })).toEqual([])
    expect(unlisted(files, { files: ['data/', 'notes.txt'] })).toEqual([])
    expect(unlisted(files, { files: ['.'] })).toEqual([])
  })

  it('reads __dirname as the folder of the built main for an app its own build bundles, and takes the production side of NODE_ENV', () => {
    const player = lines(
      "import { readFile } from 'fs/promises'",
      "import { join } from 'path'",
      "const path = process.env.NODE_ENV === 'development' ? '../../static/map.json' : 'static/map.json'",
      'export const load = () => readFile(join(__dirname, path))'
    )
    const script = lines(
      "import { readFile } from 'node:fs/promises'",
      "import { join } from 'node:path'",
      "const at = process.env.NODE_ENV !== 'production' ? join(__dirname, '../../dist/script.js') : join(__dirname, 'script.js')",
      "export const script = () => readFile(at, 'utf-8')"
    )
    const files = { 'src/main/index.js': "import './player.js'\nimport './script.js'\n", 'src/main/player.js': player, 'src/main/script.js': script, 'static/map.json': '[]', 'dist/static/map.json': '[]', 'dist/script.js': '' }
    expect(unlisted(files, { main: 'src/main/index.js' }, 'dist/main.js')).toEqual(['dist/static/map.json src/main/player.js:4', 'dist/script.js src/main/script.js:4'])
  })

  it('reads process.resourcesPath as the folder above the app\'s, so only its app folder is a file of the project', () => {
    const main = lines("const fs = require('node:fs')", "const path = require('node:path')", "fs.readFileSync(path.join(process.resourcesPath, 'app', 'notes.txt'))", "fs.readFileSync(path.join(process.resourcesPath, 'extra.bin'))")
    expect(unlisted({ 'main.js': main, 'notes.txt': 'notes', 'extra.bin': 'x' })).toEqual(['notes.txt main.js:3'])
  })

  it('says nothing of a path built as the app runs, of a file that is not there, of one outside the project and of a package\'s read', () => {
    const main = lines(
      "const fs = require('node:fs')",
      "const path = require('node:path')",
      "require('reader')",
      'fs.readFileSync(path.join(__dirname, process.argv[2]))',
      "fs.readFileSync(path.join(__dirname, 'missing.json'))",
      "fs.readFileSync(path.join(__dirname, '..', 'outside.json'))",
      "fs.readFileSync(path.join(__dirname, Math.random() > 0.5 ? 'a.json' : 'b.json'))"
    )
    const reader = "const fs = require('node:fs')\nfs.readFileSync(require('node:path').join(__dirname, 'package.json'))\n"
    expect(unlisted({ 'main.js': main, 'a.json': '{}', 'b.json': '{}', 'node_modules/reader/package.json': '{ "name": "reader", "main": "index.js" }', 'node_modules/reader/index.js': reader })).toEqual([])
  })

  it('reads the preload as main is read, and a process from its own folder', () => {
    const reads = (file: string): string => `const fs = require('node:fs')\nfs.readFileSync(require('node:path').join(__dirname, '${file}'))\n`
    const files = { 'main.js': "require('electron')\n", 'preload.js': reads('preload.json'), 'jobs/worker.js': reads('job.json'), 'preload.json': '{}', 'jobs/job.json': '{}' }
    expect(unlisted(files, { preload: 'preload.js', processes: ['jobs/worker.js'] })).toEqual(['jobs/job.json jobs/worker.js:2', 'preload.json preload.js:2'])
  })
})

describe('the hint init and build print', () => {
  const MAIN = lines(
    "const { app, BrowserWindow } = require('electron')",
    "const fs = require('node:fs')",
    "const path = require('node:path')",
    "app.whenReady().then(() => { fs.readFileSync(path.join(__dirname, 'data/map.json')); new BrowserWindow().loadFile('index.html') })"
  )
  const said = words.findingLine({ level: 'hint', file: 'main.js:4', what: words.electronUnlistedRead('data/map.json') })

  it('init says it once, after the file it wrote', async () => {
    const ran = await run(writeFolder(appFiles({ 'main.js': MAIN, 'data/map.json': '[]' })), { PATH: '/nonexistent' }, 'init')
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(ran.out.slice(-3)).toEqual([words.electronWrote(['orivon.json']), said, words.initVisitorInvite(['title', 'description', 'icon', 'background'], '.orivon/visitor-page', false)])
  })

  it.skipIf(!SHIM_BOOTS)('build says it once, beside what it says of the app it bundled, and builds', async () => {
    const { dir } = app({ 'main.js': MAIN, 'data/map.json': '[]' })
    const ran = await run(dir, { PATH: dirname(process.execPath), ORIVON_SHIM_ROOT: SHIM }, 'build')
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(ran.out.filter((line) => line === said)).toHaveLength(1)
    const listed = app({ 'main.js': MAIN, 'data/map.json': '[]' }, { files: ['data'] })
    expect((await run(listed.dir, { PATH: dirname(process.execPath), ORIVON_SHIM_ROOT: SHIM }, 'build')).out).not.toContain(said)
  })
})
