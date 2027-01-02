// Detection in an Electron app: the crawl starts from main, the preload, each process and the scripts of each page, each
// with its role, as one graph over one cache. A permission main, the preload or a process asks for is one of the Web3site;
// a file two roles reach is read once, and its uses are given once unless the side it runs on changes what it reads; what
// detection cannot see in main and the preload (a module named as the code runs, a host it builds) is a warning with its line.
import { cpSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { crawl } from '../src/detect/crawl.ts'
import type { Crawled } from '../src/detect/crawl.ts'
import { entriesOf } from '../src/detect/entries.ts'
import { detect } from '../src/detect/index.ts'
import { projectResolver } from '../src/detect/resolve.ts'
import type { Use } from '../src/detect/types.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import { supportReport } from '../src/report/support.ts'
import type { SupportTable } from '../src/report/support-table.ts'
import * as words from '../src/words.ts'

const TOY = join(import.meta.dirname, 'fixtures', 'electron-toy')

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** Every file under `dir` dated a minute ago, so the cache trusts their size and time on the next run. */
function aged (dir: string): void {
  const then = new Date(Date.now() - 60_000)
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile()) utimesSync(join(entry.parentPath, entry.name), then, then)
  }
}

function projectIn (dir: string): Project {
  const loaded = loadProject(dir)
  if (loaded.project === undefined) throw new Error(loaded.findings.map((finding) => finding.what).join('; '))
  return loaded.project
}

function projectOf (files: Readonly<Record<string, string>>): Project {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'orivon-detect-electron-')))
  folders.push(dir)
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  aged(dir)
  return projectIn(dir)
}

/** An Electron app with no build: main, the preload and one page in the folder of orivon.json, with `files` over them. */
function app (files: Readonly<Record<string, string>> = {}, electron: Readonly<Record<string, unknown>> = {}): Record<string, string> {
  return {
    'package.json': JSON.stringify({ name: 'roles-app', version: '1.0.0', main: 'main.js' }),
    'orivon.json': JSON.stringify({ electron: { main: 'main.js', preload: 'preload.js', page: 'index.html', ...electron } }),
    'index.html': '<!doctype html>\n<html><body><script type="module" src="page.js"></script></body></html>\n',
    'main.js': "const { app } = require('electron')\napp.whenReady()\n",
    'preload.js': "const { contextBridge } = require('electron')\ncontextBridge.exposeInMainWorld('api', {})\n",
    'page.js': "document.title = 'roles'\n",
    ...files
  }
}

/** One run of the crawl over the entries of `project`, with its cache. */
const run = (project: Project): Crawled =>
  crawl(entriesOf(project).entries, { dir: project.dir, resolver: projectResolver(project.dir), cache: join(project.stateDir, 'cache') })

const placesOf = (uses: readonly Use[], file: string): string[] => uses.filter((use) => use.file === file).map((use) => `${use.role} ${use.module}.${use.member ?? '*'}:${String(use.line)}`)

/** The file a module would read, written as its page reads it. */
const SHARED = "import fs from 'node:fs'\nexport const notes = () => fs.readFileSync('notes.txt', 'utf8')\n"

describe('the entries of an Electron app', () => {
  it('are main, the preload, each process and the scripts of each page, each with its role', () => {
    const project = projectOf(app({ 'jobs/server.js': '\n', 'classic.js': '\n', 'index.html': '<script src="classic.js"></script><script type="module" src="page.js"></script>\n' }, { processes: ['jobs/server.js'] }))
    expect(entriesOf(project).entries.map((entry) => `${entry.role} ${entry.file.slice(project.dir.length + 1).split(sep).join('/')}`)).toEqual([
      'main main.js', 'preload preload.js', 'process jobs/server.js', 'page classic.js', 'page page.js'
    ])
  })

  it('leave out a page the app has not built yet, and a page script beside it is read once it is', () => {
    const files = app({ 'index.html': '' }, { page: 'dist/index.html', build: 'node build.js' })
    const { 'index.html': _none, ...rest } = files
    const project = projectOf(rest)
    expect(entriesOf(project).entries.map((entry) => entry.role)).toEqual(['main', 'preload'])
    mkdirSync(join(project.dir, 'dist'))
    writeFileSync(join(project.dir, 'dist/index.html'), '<script src="/app.js"></script>\n')
    writeFileSync(join(project.dir, 'dist/app.js'), '\n')
    expect(entriesOf(project).entries.map((entry) => `${entry.role} ${entry.file.slice(project.dir.length + 1).split(sep).join('/')}`)).toEqual(['main main.js', 'preload preload.js', 'page dist/app.js'])
  })
})

describe('a permission main, the preload or a process asks for', () => {
  it('is a row of the Permissions block and a capability of the Web3site, at its own file and line', async () => {
    const found = await detect(projectOf(app({
      'main.js': "const net = require('node:net')\nnet.connect(6667, 'irc.example.com')\n",
      'preload.js': "const fs = require('node:fs')\nfs.readFileSync('notes.txt')\n",
      'jobs/server.js': "const http = require('node:http')\nhttp.createServer(() => undefined).listen(8080)\n"
    }, { processes: ['jobs/server.js'] })))
    expect(found.rows.map((row) => `${row.permission} ${row.value ?? ''} ${row.file}:${String(row.line)}`)).toEqual([
      'net.tcp.listen.network 8080 jobs/server.js:2',
      'net.tcp.connect irc.example.com:6667 main.js:2',
      'fs  preload.js:1'
    ])
    expect(found.capabilities).toEqual({ net: { tcp: { connect: ['irc.example.com:6667'], listen: { network: ['8080'] } } }, fs: {} })
    expect([...new Set(found.uses.map((use) => `${use.role} ${use.file}`))]).toEqual(['process jobs/server.js', 'main main.js', 'preload preload.js'])
  })
})

describe('the permission to keep files, which the script that starts the main process waits for only when files are packed for it', () => {
  const FS_AT_PROJECT_FILE = { permission: 'fs', value: null, reads: words.READS_FS, file: 'orivon.json', line: 3 }
  /** `orivon.json` written over several lines, with the `electron` block opening on the third. */
  const spread = (electron: Readonly<Record<string, unknown>>): string => `{\n  "name": "Roles",\n  "electron": ${JSON.stringify(electron)}\n}\n`

  it('is a row and a capability of an Electron app that lists files, at the electron block of orivon.json when no line of its code asks for it', async () => {
    const found = await detect(projectOf(app({ 'orivon.json': spread({ main: 'main.js', preload: 'preload.js', page: 'index.html', files: ['static'] }), 'static/a.txt': 'a\n' })))
    expect(found.rows).toEqual([FS_AT_PROJECT_FILE])
    expect(found.capabilities).toEqual({ fs: {} })
  })

  it.each([['lists no files', {}], ['lists an empty list', { files: [] }]] as const)('is no row and no capability of an Electron app that %s and whose code asks for none: its start waits for no folder', async (_name, extra) => {
    const found = await detect(projectOf(app({ 'orivon.json': spread({ main: 'main.js', preload: 'preload.js', page: 'index.html', ...extra }) })))
    expect(found.rows).toEqual([])
    expect(found.capabilities).toEqual({})
  })

  it('is there before the app\'s own build has written the main process and the page, for an app that lists files', async () => {
    const { 'main.js': _main, 'preload.js': _preload, 'index.html': _page, ...rest } = app({ 'orivon.json': spread({ main: 'build/main.js', page: 'dist/index.html', build: 'node build.js', files: ['static'] }), 'static/a.txt': 'a\n' })
    const found = await detect(projectOf(rest))
    expect(found.uses).toEqual([])
    expect(found.rows).toEqual([FS_AT_PROJECT_FILE])
    expect(found.capabilities).toEqual({ fs: {} })
  })

  it('keeps the line of the app\'s own code that asks for it, and is given to no project without an electron block', async () => {
    const own = await detect(projectOf(app({ 'main.js': "const fs = require('node:fs')\nfs.readFileSync('notes.txt')\n" })))
    expect(own.rows.map((row) => `${row.permission} ${row.file}:${String(row.line)}`)).toEqual(['fs main.js:1'])
    const listed = await detect(projectOf(app({ 'main.js': "const fs = require('node:fs')\nfs.readFileSync('notes.txt')\n", 'notes.txt': 'n\n' }, { files: ['notes.txt'] })))
    expect(listed.rows.map((row) => `${row.permission} ${row.file}:${String(row.line)}`)).toEqual(['fs main.js:1'])
    const site = await detect(projectOf({ 'orivon.json': '{ "framework": "html" }', 'index.html': '<script type="module" src="page.js"></script>\n', 'page.js': "document.title = 'site'\n" }))
    expect(site.rows).toEqual([])
    expect(site.capabilities).toEqual({})
  })
})

describe('a file two roles reach', () => {
  it('is read and parsed once, and its uses are given once, under the role that reached it first', () => {
    const project = projectOf(app({ 'main.js': "import { notes } from './shared.js'\nnotes()\n", 'page.js': "import { notes } from './shared.js'\nnotes()\n", 'shared.js': SHARED }))
    const crawled = run(project)
    expect(placesOf(crawled.uses, 'shared.js')).toEqual(['main fs.*:1', 'main fs.readFileSync:2'])
    expect(crawled.parsed).toEqual(['main.js', 'page.js', 'preload.js', 'shared.js'])
    expect(crawled.read).toEqual(['main.js', 'page.js', 'preload.js', 'shared.js'])
  })

  it('is read again, and gives its uses once for each role, where the side it runs on changes what a name means', () => {
    const project = projectOf(app({ 'main.js': "import './shared.js'\n", 'page.js': "import './shared.js'\n", 'shared.js': `import { EventEmitter } from 'events'\nnew EventEmitter()\n${SHARED}` }))
    // On the page `events` is the package of that name; in main it is Node's module.
    const builtins = (specifier: string, _importer: string, side: string): boolean => side === 'browser' && specifier === 'events'
    const crawled = crawl(entriesOf(project).entries, { dir: project.dir, resolver: projectResolver(project.dir), builtins })
    expect(placesOf(crawled.uses, 'shared.js')).toEqual(['main events.*:1', 'main events.EventEmitter:2', 'main fs.*:3', 'page fs.*:3', 'main fs.readFileSync:4', 'page fs.readFileSync:4'])
    expect(crawled.parsed.filter((file) => file === 'shared.js')).toHaveLength(2)
  })

  it('reached from main and the preload, which both run as Node, is one reading', () => {
    const project = projectOf(app({ 'main.js': "import './shared.js'\n", 'preload.js': "import './shared.js'\n", 'shared.js': SHARED }))
    const crawled = run(project)
    expect(placesOf(crawled.uses, 'shared.js')).toEqual(['main fs.*:1', 'main fs.readFileSync:2'])
    expect(crawled.parsed.filter((file) => file === 'shared.js')).toHaveLength(1)
  })
})

describe('the crawl of the toy Electron app', () => {
  it('parses each file once with its role, and a second run reads and parses none', () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'orivon-detect-electron-toy-')))
    folders.push(dir)
    cpSync(TOY, dir, { recursive: true })
    aged(dir)
    const project = projectIn(dir)
    const cold = run(project)
    expect(cold.parsed).toEqual(['classic.js', 'main.js', 'module.js', 'preload.js'])
    expect(cold.read).toEqual(cold.parsed)
    expect([...new Set(cold.uses.map((use) => `${use.role} ${use.file}`))].sort()).toEqual(['main main.js', 'preload preload.js'])
    const warm = run(project)
    expect(warm.read).toEqual([])
    expect(warm.parsed).toEqual([])
    expect(warm.uses).toEqual(cold.uses)
  })
})

describe('what detection cannot see in main and the preload', () => {
  it('a module named as the code runs, and a host it builds, are each a warning that names the line', async () => {
    const found = await detect(projectOf(app({
      'main.js': "const net = require('node:net')\nconst plugin = require(process.env.PLUGIN)\nnet.connect(6667, require('node:os').hostname())\n",
      'preload.js': "const lang = navigator.language\nawait import(`./locales/${lang}.js`)\n"
    })))
    expect(found.warnings.map((warning) => `${warning.kind} ${warning.file}:${String(warning.line)}`)).toEqual(['not-declared main.js:2', 'host main.js:3', 'not-declared preload.js:2'])
    expect(found.warnings.find((warning) => warning.kind === 'not-declared')?.text).toBe(words.WARN_COMPUTED_MODULE)
  })

  it('a name the code writes as a constant is no warning: the module it names is read', async () => {
    const found = await detect(projectOf(app({ 'main.js': "const name = 'node:fs'\nconst fs = require(name)\nfs.readFileSync('a')\n" })))
    expect(found.warnings).toEqual([])
    expect(found.rows.map((row) => `${row.permission} ${row.file}:${String(row.line)}`)).toEqual(['fs main.js:2'])
  })

  it('a module the page names as it runs is not one: a page loads its own parts so', async () => {
    const found = await detect(projectOf(app({ 'page.js': 'const part = location.hash.slice(1)\nawait import(`./parts/${part}.js`)\n' })))
    expect(found.warnings).toEqual([])
  })
})

/** A package whose `browser` field turns its sockets off: a browser build of it opens none, a Node build opens both. */
const SOCKETS_OFF_IN_BROWSER = {
  'node_modules/swarm-client/package.json': JSON.stringify({ name: 'swarm-client', version: '1.0.0', main: 'index.js', browser: { './lib/sockets.js': false, net: false, dgram: false } }),
  'node_modules/swarm-client/index.js': "const sockets = require('./lib/sockets.js')\nmodule.exports = function start () { if (sockets) sockets() }\n",
  'node_modules/swarm-client/lib/sockets.js': "const net = require('net')\nconst dgram = require('dgram')\nmodule.exports = function () {\n  net.connect(6881, 'peer.example.com')\n  const socket = dgram.createSocket('udp4')\n  socket.bind(6771)\n}\n"
}
const SOCKET_ROWS = ['net.tcp.connect peer.example.com:6881 node_modules/swarm-client/lib/sockets.js:4', 'net.udp.bind.network 6771 node_modules/swarm-client/lib/sockets.js:6']
const rowsOf = (found: { rows: readonly { permission: string, value: string | null, file: string, line: number }[] }): string[] =>
  found.rows.map((row) => `${row.permission} ${row.value ?? ''} ${row.file}:${String(row.line)}`)

describe('the pages of an Electron app, read on the side they are bundled for', () => {
  it('reach the sockets of a package that a browser build leaves out, since the SDK bundles them for Node', async () => {
    const found = await detect(projectOf(app({ 'index.html': '<!doctype html>\n<script src="page.js"></script>\n', 'page.js': "const start = require('swarm-client')\nstart()\n", ...SOCKETS_OFF_IN_BROWSER })))
    expect(rowsOf(found)).toEqual(SOCKET_ROWS)
  })

  it('reach them through a file of the app outside the folder of its pages that a page loads', async () => {
    const found = await detect(projectOf(app({
      'static/index.html': '<!doctype html>\n<script>require(\'../renderer/main.js\')</script>\n',
      'renderer/main.js': "require('swarm-client')()\n",
      ...SOCKETS_OFF_IN_BROWSER
    }, { page: 'static/index.html' })))
    expect(rowsOf(found)).toEqual(SOCKET_ROWS)
  })

  it('leave an ordinary site\'s page read as a browser build takes it: the sockets are not there', async () => {
    const found = await detect(projectOf({ 'orivon.json': '{}\n', 'index.html': '<!doctype html>\n<script type="module" src="page.js"></script>\n', 'page.js': "import start from 'swarm-client'\nstart()\n", ...SOCKETS_OFF_IN_BROWSER }))
    expect(rowsOf(found)).toEqual([])
  })

  it('leave the source of a framework\'s page in a project that is a desktop app as well read as its framework bundles it, for the browser', async () => {
    const found = await detect(projectOf({
      'package.json': JSON.stringify({ name: 'both-app', version: '1.0.0', main: 'main.cjs', devDependencies: { vite: '8.0.0' } }),
      'orivon.json': JSON.stringify({ framework: 'vite', electron: { main: 'main.cjs', page: 'dist/index.html' } }),
      'main.cjs': "const { app } = require('electron')\napp.whenReady()\n",
      'index.html': '<!doctype html>\n<script type="module" src="/src/main.js"></script>\n',
      'src/main.js': "import start from 'swarm-client'\nstart()\n",
      'dist/index.html': '<!doctype html>\n<script type="module" src="/assets/index.js"></script>\n',
      'dist/assets/index.js': "document.title = 'built'\n",
      ...SOCKETS_OFF_IN_BROWSER
    }))
    expect(rowsOf(found)).toEqual([])
  })
})

describe('the support report of an Electron app', () => {
  const TABLE: SupportTable = {
    schema: 1,
    node: '24.11.1',
    electron: '44',
    modules: [
      { runtime: 'node', name: 'fs', about: '', rows: [{ level: 'partial', members: ['readFileSync'], note: '', report: 'a read over 2 MiB is refused' }] },
      { runtime: 'electron', name: 'electron', about: '', rows: [{ level: 'different', members: ['Tray'], note: '', report: 'does nothing: a tab has no tray icon' }] },
      { runtime: 'electron', name: 'electron.ipcRenderer', about: '', rows: [{ level: 'different', members: ['send'], note: '', report: 'runs in the page; arguments are not copied' }] }
    ],
    missing: { node: [], electron: [] }
  }

  it('joins the uses of every role to the table, sorted as the page prints them, a line two roles share printed once', async () => {
    const found = await detect(projectOf(app({
      'main.js': "const { Tray } = require('electron')\nimport { notes } from './shared.js'\nnew Tray('icon.png')\n",
      'preload.js': "const { ipcRenderer } = require('electron')\nipcRenderer.send('ready')\n",
      'page.js': "import { notes } from './shared.js'\nnotes()\n",
      'shared.js': SHARED
    })))
    expect(supportReport(found.uses, TABLE, { full: true })).toEqual([
      'Node and Electron support',
      words.SUPPORT_HEADINGS.limited,
      '  ◐ partial   fs.readFileSync   shared.js:2   a read over 2 MiB is refused',
      words.SUPPORT_HEADINGS.different,
      '  ≠ different   electron.ipcRenderer.send   preload.js:2   runs in the page; arguments are not copied',
      '  ≠ different   electron.Tray               main.js:3      does nothing: a tab has no tray icon',
      '',
      words.supportSummary({ stops: 0, limited: 1, unknown: 0, different: 2 })
    ])
  })
})
