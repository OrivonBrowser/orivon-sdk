// A file an Electron app's code reads from the app's own folder, by a path the code writes out, is packed as if
// `electron.files` named it, and `build` says so at the line that reads it. Only a file inside the project is packed, never a
// link, a dotfile, a package's file or a key. A name the code works out from a list of its own gives the list's files; one it
// cannot read, and a file that is not there, are warnings.
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { AUTO_FILES, autoFiles, composedFor } from '../src/electron/auto-files.ts'
import type { AutoFiles } from '../src/electron/auto-files.ts'
import { packFiles } from '../src/electron/files-pack.ts'
import type { ElectronSettings, Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { writeFolder } from './docs-pages-support.ts'
import { SHIM_BOOTS } from './electron-support.ts'
import { SHIM, projectOf } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const PAGE = '<!doctype html>\n<title>App</title>\n'
const lines = (...rows: string[]): string => `${rows.join('\n')}\n`
const NODE = ["const fs = require('node:fs')", "const path = require('node:path')"]

/** The files of an app whose package.json starts it from `packaged`, with `files` written over them. */
const appFiles = (files: Readonly<Record<string, string>>, packaged = 'main.js'): Record<string, string> =>
  ({ 'package.json': JSON.stringify({ name: 'reads', version: '1.0.0', main: packaged, devDependencies: { electron: '43.4.0' } }), 'index.html': PAGE, ...files })

/** That app with an `electron` block of `orivon.json`, whose main is `main.js` unless `electron` says otherwise. */
const app = (files: Readonly<Record<string, string>>, electron: Partial<ElectronSettings> = {}, packaged = 'main.js', extra: object = {}): Project =>
  projectOf({ ...appFiles(files, packaged), 'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'index.html', ...electron }, ...extra }) })

const auto = async (project: Project): Promise<AutoFiles> => autoFiles(project, project.settings.electron as ElectronSettings, await composedFor(project))
/** What is packed, without the package.json every app that reads files is given. */
const packed = (found: AutoFiles): string[] => found.paths.filter((path) => path !== 'package.json')
/** What is said, without the line of the copy of package.json. */
const said = (found: AutoFiles): string[] => found.findings.filter((finding) => finding.file !== 'package.json').map((finding) => words.findingLine(finding))
const read = (files: Readonly<Record<string, string>>, electron: Partial<ElectronSettings> = {}, packaged = 'main.js'): Promise<AutoFiles> => auto(app(files, electron, packaged))

const MAIN_READS = lines(
  ...NODE,
  "const { app } = require('electron')",
  "fs.readFileSync(path.join(__dirname, 'data', 'map.json'))",
  "fs.createReadStream(`${app.getAppPath()}/notes.txt`)",
  "fs.readFileSync(path.join(__dirname, 'data/map.json'), 'utf8')"
)
const DATA = { 'main.js': MAIN_READS, 'data/map.json': '[]', 'notes.txt': 'notes' }

describe('what is packed because the code reads it', () => {
  it('packs each file once, with package.json, and says so at the first line that reads it', async () => {
    const found = await read(DATA)
    expect(found.paths).toEqual(['data/map.json', 'notes.txt', 'package.json'])
    expect(said(found)).toEqual([
      words.findingLine({ level: 'hint', file: 'main.js:4', what: words.electronReadPacked(['data/map.json']) }),
      words.findingLine({ level: 'hint', file: 'main.js:5', what: words.electronReadPacked(['notes.txt']) })
    ])
  })

  it('leaves what electron.files lists to it, and says nothing of it', async () => {
    const found = await read(DATA, { files: ['data/', 'notes.txt', 'package.json'] })
    expect(found).toEqual({ paths: [], findings: [] })
  })

  it('packs only where the composed manifest declares fs, and says what that leaves out', async () => {
    expect(await read({ 'main.js': "require('electron')\n" })).toEqual({ paths: [], findings: [] })
    // What orivon.json writes is merged with what detection finds: neither of these takes fs away.
    for (const capabilities of [{}, { secrets: {} }]) expect((await auto(app(DATA, {}, 'main.js', { capabilities }))).paths).toContain('data/map.json')
    const off = await auto(app(DATA, {}, 'main.js', { detectPermissions: false }))
    expect(off.paths).toEqual([])
    expect(said(off)).toEqual([
      words.findingLine({ level: 'warning', file: 'main.js:4', what: words.electronReadNoFs(['data/map.json']) }),
      words.findingLine({ level: 'warning', file: 'main.js:5', what: words.electronReadNoFs(['notes.txt']) })
    ])
    expect((await auto(app({ 'main.js': "require('electron')\n" }, {}, 'main.js', { capabilities: { fs: {} } }))).paths).toEqual(['package.json'])
  })

  it('packs nothing for an editor that reads only what its person picks', async () => {
    const main = lines(...NODE, "const { dialog } = require('electron')", "async function open () { const { filePaths } = await dialog.showOpenDialog({}); fs.readFileSync(filePaths[0], 'utf8') }")
    expect(await read({ 'main.js': main })).toEqual({ paths: [], findings: [] })
  })

  it('reads __dirname as the folder of the built main for an app its own build bundles, and takes the production side of NODE_ENV', async () => {
    const player = lines(
      "import { readFile } from 'fs/promises'",
      "import { join } from 'path'",
      "const path = process.env.NODE_ENV === 'development' ? '../../static/map.json' : 'static/map.json'",
      'export const load = () => readFile(join(__dirname, path))'
    )
    const files = { 'src/main/index.js': "import './player.js'\n", 'src/main/player.js': player, 'static/map.json': '[]', 'dist/static/map.json': '[]' }
    expect(packed(await read(files, { main: 'src/main/index.js' }, 'dist/main.js'))).toEqual(['dist/static/map.json'])
  })

  it('reads process.resourcesPath as the folder above the app\'s, the preload as main and a process from its own folder', async () => {
    const main = lines(...NODE, "fs.readFileSync(path.join(process.resourcesPath, 'app', 'notes.txt'))", "fs.readFileSync(path.join(process.resourcesPath, 'extra.bin'))")
    expect(packed(await read({ 'main.js': main, 'notes.txt': 'notes', 'extra.bin': 'x' }))).toEqual(['notes.txt'])
    const reads = (file: string): string => lines("const fs = require('node:fs')", `fs.readFileSync(require('node:path').join(__dirname, '${file}'))`)
    const files = { 'main.js': "require('electron')\n", 'preload.js': reads('preload.json'), 'jobs/worker.js': reads('job.json'), 'preload.json': '{}', 'jobs/job.json': '{}' }
    expect(packed(await read(files, { preload: 'preload.js', processes: ['jobs/worker.js'] }))).toEqual(['jobs/job.json', 'preload.json'])
  })

  it('reads a script of a page, through a constant of another file and the list its names come from', async () => {
    const config = "const path = require('node:path')\nmodule.exports = { STATIC: path.join(__dirname, '..', 'static'), DEFAULTS: [{ torrent: 'a.torrent', poster: 'a.jpg' }, { torrent: 'b.torrent', poster: 'b.jpg' }] }\n"
    const state = lines(
      ...NODE,
      "const config = require('./config.js')",
      'config.DEFAULTS.forEach((t) => { fs.copyFileSync(path.join(config.STATIC, t.poster), 1) })',
      'function one (t) { return fs.readFileSync(path.join(config.STATIC, t.torrent)) }',
      'config.DEFAULTS.map(one)',
      "for (const name of ['c.txt', 'd.txt']) fs.readFileSync(path.join(config.STATIC, name))"
    )
    const files = { 'main.js': "require('electron')\n", 'index.html': `${PAGE}<script>require('./build/state.js')</script>\n`, 'build/state.js': state, 'build/config.js': config }
    const held = Object.fromEntries(['a.torrent', 'a.jpg', 'b.torrent', 'b.jpg', 'c.txt', 'd.txt'].map((name) => [`static/${name}`, name]))
    expect(packed(await read({ ...files, ...held }))).toEqual(Object.keys(held).sort())
  })

  it('packs the files of a folder it lists, and none of the whole project', async () => {
    const main = lines(...NODE, "fs.readdirSync(path.join(__dirname, 'locales'))", 'fs.readdirSync(__dirname)')
    expect(packed(await read({ 'main.js': main, 'locales/en.json': '{}', 'locales/deep/it.json': '{}', 'locales/.hidden': 'x' }))).toEqual(['locales/deep/it.json', 'locales/en.json'])
    const files = { 'main.js': main, 'locales/en.json': '{}', 'locales/deep/it.json': '{}' }
    expect(packed(await read(files, { files: ['locales/deep'] }))).toEqual(['locales/en.json'])
  })
})

describe('what is never packed', () => {
  it('leaves out a file outside the project, a link, a dotfile, a package\'s file and a key, and says why', async () => {
    // Put together here, so that the repository's own search for secrets does not take the fixture for one.
    const key = `-----BEGIN ${'PRIVATE'} KEY-----\nabc\n`
    const names = ['.env', 'server.pem', 'id_ed25519', 'saved.txt', 'linked/a.txt', 'link.txt', 'node_modules/x/data.json', '../outside.txt']
    const main = lines(...NODE, ...names.map((name) => `fs.readFileSync(path.join(__dirname, '${name}'))`))
    const project = app({ 'main.js': main, '.env': 'A=1', 'server.pem': 'x', id_ed25519: 'x', 'saved.txt': key, 'real/a.txt': 'a', 'node_modules/x/data.json': '{}' })
    symlinkSync(join(project.dir, 'real'), join(project.dir, 'linked'))
    symlinkSync(join(project.dir, 'real/a.txt'), join(project.dir, 'link.txt'))
    writeFileSync(join(dirname(project.dir), 'outside.txt'), 'x')
    const found = await auto(project)
    expect(packed(found)).toEqual([])
    for (const [at, name] of ['.env', 'server.pem', 'id_ed25519', 'saved.txt'].entries()) {
      expect(said(found)).toContain(words.findingLine({ level: 'warning', file: `main.js:${String(at + 3)}`, what: words.electronReadPrivate(name, ['settings', 'key', 'key', 'secret'][at] as string) }))
    }
  })
})

describe('what cannot be packed', () => {
  it('warns of a folder whose names the code works out as it runs, and says nothing where the folder is the project', async () => {
    const main = lines(...NODE, "fs.readFileSync(path.join(__dirname, 'locales', process.argv[2] + '.json'))", 'fs.readFileSync(path.join(__dirname, process.argv[3]))')
    const found = await read({ 'main.js': main, 'locales/en.json': '{}' })
    expect(packed(found)).toEqual([])
    expect(said(found)).toEqual([words.findingLine({ level: 'warning', file: 'main.js:3', what: words.electronReadUnknown('locales') })])
  })

  it('warns of a file that is not there, unless the code asks whether it is or catches the failure', async () => {
    const main = lines(
      ...NODE,
      "fs.readFileSync(path.join(__dirname, 'missing.json'))",
      "if (fs.existsSync(path.join(__dirname, 'asked.json'))) fs.readFileSync(path.join(__dirname, 'asked.json'))",
      "try { fs.readFileSync(path.join(__dirname, 'tried.json')) } catch {}"
    )
    expect(said(await read({ 'main.js': main }))).toEqual([words.findingLine({ level: 'warning', file: 'main.js:3', what: words.electronReadMissing('missing.json') })])
  })

  it('packs none of them past the limit, and says which folders hold them', async () => {
    const project = app({ 'main.js': lines(...NODE, "fs.readdirSync(path.join(__dirname, 'many'))") })
    mkdirSync(join(project.dir, 'many'))
    for (let at = 0; at <= AUTO_FILES; at += 1) writeFileSync(join(project.dir, 'many', `${String(at)}.txt`), 'x')
    const found = await auto(project)
    expect(found.paths).toEqual(['package.json'])
    expect(said(found)).toHaveLength(1)
    expect(said(found)[0]).toContain('many (801 files')
  })
})

describe('the build', () => {
  const MAIN = lines(
    "const { app, BrowserWindow } = require('electron')",
    ...NODE,
    "app.whenReady().then(() => { fs.readFileSync(path.join(__dirname, 'data/map.json')); new BrowserWindow().loadFile('index.html') })"
  )
  const line = words.findingLine({ level: 'hint', file: 'main.js:4', what: words.electronReadPacked(['data/map.json']) })

  it('packs what the code reads into the index, with no electron.files', async () => {
    const project = app({ 'main.js': MAIN, 'data/map.json': '[]' })
    const out = join(project.dir, 'out')
    mkdirSync(out)
    const done = packFiles(project, out, undefined, await auto(project))
    expect(done.files).not.toBeNull()
    expect(done.findings.map((finding) => words.findingLine(finding))).toContain(line)
  })

  it('init says nothing of electron.files for it', async () => {
    const ran = await run(writeFolder(appFiles({ 'main.js': MAIN, 'data/map.json': '[]' })), { PATH: '/nonexistent' }, 'init')
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(ran.out.join('\n')).not.toContain('electron.files')
  })

  it.skipIf(!SHIM_BOOTS)('build says it once, and builds', async () => {
    const { dir } = app({ 'main.js': MAIN, 'data/map.json': '[]' })
    const ran = await run(dir, { PATH: dirname(process.execPath), ORIVON_SHIM_ROOT: SHIM }, 'build')
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(ran.out.filter((one) => one === line)).toHaveLength(1)
  })
})
