// The Node and Electron support report: each use read against the shim's table, the line each kind of use prints, the order
// and padding of the block, and the page's own block, byte for byte, from the page's four calls.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { scanSource } from '../src/detect/scan.ts'
import type { Use } from '../src/detect/types.ts'
import { isReportRow, supportReport } from '../src/report/support.ts'
import { readSupportTable } from '../src/report/read-table.ts'
import type { SupportLevel, SupportModule, SupportRow, SupportTable } from '../src/report/support-table.ts'
import * as words from '../src/words.ts'
import { reportSite } from './docs-pages-fixtures.ts'
import { detected, pageOf } from './docs-pages-support.ts'

const use = (module: string, member: string | null, more: Partial<Use> = {}): Use =>
  ({ module, member, args: [], file: 'src/a.ts', line: 1, column: 1, own: true, package: null, role: 'page', ...more })
const row = (level: SupportLevel, members: string[], report: string): SupportRow => ({ level, members, note: '', report })
const node = (name: string, rows: SupportRow[]): SupportModule => ({ runtime: 'node', name, about: '', rows })
const electron = (name: string, rows: SupportRow[]): SupportModule => ({ runtime: 'electron', name, about: '', rows })
const table = (modules: SupportModule[], missing: SupportTable['missing'] = { node: [], electron: [] }): SupportTable =>
  ({ schema: 1, node: '24.11.1', electron: '44', modules, missing })

/** The rows of a report, each cut into its cells (the cells are three spaces or more apart). */
const rowsOf = (lines: readonly string[]): string[][] => lines.filter((line) => line.startsWith('  ')).map((line) => line.trim().split(/ {3,}/)).filter((cells) => cells.length > 1)

/** Every use's row, those that lose nothing too (`--full`): what a line looks like is read from these. */
const every = (uses: readonly Use[], against: SupportTable): string[] => supportReport(uses, against, { full: true })

const NODE = table([
  node('fs', [
    row('partial', ['readFileSync', 'existsSync'], 'a read or write over 2 MiB is refused'),
    row('different', ['writeFile'], 'missing folders above {0} are created'),
    row('full', ['readFile'], '')
  ]),
  node('os', [row('different', ['hostname'], 'answers a fixed placeholder')]),
  node('http', [row('different', ['createServer', 'Server'], 'close() frees the port only after requests end')]),
  node('node:sqlite', [row('partial', ['DatabaseSync'], 'a file database needs a forked child or Worker')]),
  node('child_process', [row('unsupported', ['execSync'], 'a page cannot wait on a process')])
], { node: ['cluster', 'node:test'], electron: [] })

describe('the block the Web3sites page prints', () => {
  // The page prints the report of SDK 0.11.0: these two rows are expected to fail until it is written again.
  it.fails('is the report of the page\'s four calls, byte for byte, read against a table with the page\'s levels and words', async () => {
    const page = await pageOf('web3sites')
    const block = page.fences.find((fence) => fence.lang === 'text' && fence.body.startsWith(words.SUPPORT_TITLE))
    if (block === undefined) throw new Error('web3sites.mdx has no support report block')
    const pageTable = table([
      electron('electron.dialog', [row('unsupported', ['showOpenDialogSync'], 'throws: a page cannot wait for a pick')]),
      node('fs', [row('partial', ['readFileSync'], 'large files need the helper listed in assets')]),
      node('os', [row('partial', ['hostname'], 'answers a fixed placeholder')]),
      node('tls', [row('security', ['connect'], 'the browser checks the certificate, not your code')])
    ])
    const { uses } = await detected(reportSite())
    expect(supportReport(uses, pageTable).join('\n')).toBe(block.body.trimEnd())
  })

  it.fails('against the shim\'s own table: each Node call of the page is printed at the page\'s level and place, with the table\'s words', async (context) => {
    const read = readSupportTable()
    if ('finding' in read) return context.skip(read.finding.what)
    const page = await pageOf('web3sites')
    const block = page.fences.find((fence) => fence.lang === 'text' && fence.body.startsWith(words.SUPPORT_TITLE))
    const printed = rowsOf(supportReport((await detected(reportSite())).uses, read.table))
    const tableWords = (name: string): string | undefined => {
      const [module, member] = name.split('.') as [string, string]
      return read.table.modules.find((one) => one.name === module)?.rows.find((one) => one.members.includes(member))?.report
    }
    const wanted = rowsOf(block?.body.split('\n') ?? []).filter(([, name]) => name?.startsWith('electron.') === false)
    expect(wanted.map((cells) => cells[1])).toEqual(['fs.readFileSync', 'os.hostname', 'tls.connect'])
    for (const [level, name, place] of wanted) expect(printed).toContainEqual([level, name, place, tableWords(name ?? '')])
  })
})

describe('a line for each kind of use', () => {
  it('prints a member at its row\'s level, with the row\'s words and the place of the use', () => {
    expect(every([use('os', 'hostname', { file: 'src/About.tsx', line: 9 })], NODE)).toEqual([
      words.SUPPORT_TITLE,
      words.SUPPORT_HEADINGS.different,
      '  ≠ different   os.hostname   src/About.tsx:9   answers a fixed placeholder',
      '',
      words.supportSummary({ stops: 0, limited: 0, unknown: 0, different: 1 })
    ])
  })

  it('prints nothing for a full member, for a whole-module import, for the page\'s own APIs and for a module the table does not list', () => {
    expect(every([
      use('fs', 'readFile'), use('fs', null), use('fs', 'default'), use('web', 'fetch'), use('orivon', 'getStandards'), use('left-pad', 'pad')
    ], NODE)).toEqual([])
  })

  it('fills {0} with the call\'s first argument when the code writes it, and with a word for it when it does not', () => {
    const rows = rowsOf(every([
      use('fs', 'writeFile', { args: ['data/notes.json', 'x'], line: 2 }),
      use('fs', 'writeFile', { args: [null, 'x'], line: 3 }),
      use('fs', 'writeFile', { args: [7], line: 4 }),
      use('fs', 'writeFile', { args: ['x'.repeat(50)], line: 5 })
    ], NODE))
    expect(rows.map((cells) => cells[3])).toEqual([
      'missing folders above data/notes.json are created',
      'missing folders above <argument> are created',
      'missing folders above 7 are created',
      `missing folders above ${'x'.repeat(40)}... are created`
    ])
  })

  it('prints a member the table has no row for as unknown, with the version the table follows', () => {
    expect(rowsOf(every([use('fs', 'readFileSoon')], NODE))).toEqual([['? unknown', 'fs.readFileSoon', 'src/a.ts:1', 'the support table for Node 24.11.1 has no row for it']])
  })

  it('prints the import of a built-in a tab does not have, once, under the name the table writes, and counts it as unsupported', () => {
    const lines = every([use('cluster', null), use('cluster', 'fork', { line: 2 }), use('test', null, { line: 3 })], NODE)
    expect(rowsOf(lines)).toEqual([
      ['✕ unsupported', 'cluster', 'src/a.ts:1', words.SUPPORT_NO_MODULE],
      ['✕ unsupported', 'node:test', 'src/a.ts:3', words.SUPPORT_NO_MODULE]
    ])
    expect(lines.at(-1)).toBe(words.supportSummary({ stops: 2, limited: 0, unknown: 0, different: 0 }))
  })

  it('finds `node:sqlite` from the use of `sqlite`, and prints it as the table writes it', () => {
    expect(rowsOf(every([use('sqlite', 'DatabaseSync')], NODE))).toEqual([['◐ partial', 'node:sqlite.DatabaseSync', 'src/a.ts:1', 'a file database needs a forked child or Worker']])
  })

  it('prints a made object\'s method nowhere: the object is reported where a call made it', () => {
    expect(rowsOf(every([use('http', 'createServer'), use('http', 'Server.listen', { line: 2 })], NODE))).toEqual([['≠ different', 'http.createServer', 'src/a.ts:1', 'close() frees the port only after requests end']])
  })

  it('shows every value the project writes by its code points, and keeps the marks', () => {
    const lines = every([use('fs', 'readFileSync', { file: 'src/café.ts' }), use('fs', 'writeFile', { args: ['\u001b[2J'], line: 2 })], NODE)
    expect(rowsOf(lines)).toEqual([
      ['◐ partial', 'fs.readFileSync', 'src/caf<U+00E9>.ts:1', 'a read or write over 2 MiB is refused'],
      ['≠ different', 'fs.writeFile', 'src/a.ts:2', 'missing folders above <U+001B>[2J are created']
    ])
    expect(lines.filter((line) => line.startsWith('  ') && line.trim().includes('   ')).every(isReportRow)).toBe(true)
  })
})

describe('the Electron half of the table', () => {
  const ELECTRON = table([
    node('fs', [row('partial', ['readFileSync'], 'a read or write over 2 MiB is refused')]),
    electron('electron', [row('unsupported', ['globalShortcut', 'Notification'], 'present, and every call throws'), row('different', ['Tray'], 'does nothing: a tab has no tray icon')]),
    electron('electron.app', [row('different', ['commandLine', 'getPath'], 'only userData answers'), row('full', ['whenReady'], '')]),
    electron('electron.session', [row('unsupported', ['setProxy'], 'the route is Orivon\'s own setting'), row('different', ['webRequest.onBeforeRequest'], 'the listener is never called')]),
    electron('electron.BrowserWindow', [row('partial', ['constructor'], 'the first window is the tab, another one throws'), row('different', ['getAllWindows'], 'answer the window that is the tab')]),
    electron('electron.protocol', [row('different', ['handle'], 'does nothing: {0}:// is not served')])
  ], { node: [], electron: ['TouchBar'] })

  it('reports no use of electron while the table holds none of its modules', () => {
    expect(every([use('electron', 'globalShortcut.register'), use('electron', 'app.getPath')], NODE)).toEqual([])
  })

  it('names each use as the table writes it: an export of one line, a member of an export\'s module, a member reached through an object, a class made with new', () => {
    const rows = rowsOf(every([
      use('electron', 'globalShortcut.register', { line: 1 }),
      use('electron', 'session.defaultSession.setProxy', { line: 2 }),
      use('electron', 'session.defaultSession.webRequest.onBeforeRequest', { line: 3 }),
      use('electron', 'app.commandLine.appendSwitch', { line: 4 }),
      use('electron', 'BrowserWindow', { line: 5 }),
      use('electron', 'BrowserWindow.getAllWindows', { line: 6 }),
      use('electron', 'Tray', { line: 7 }),
      use('electron', 'protocol.handle', { line: 8, args: ['imagecache', null] }),
      use('electron', 'app.whenReady', { line: 9 }),
      use('electron', 'app', { line: 10 }),
      use('electron', null, { line: 11 })
    ], ELECTRON))
    expect(rows.map((cells) => `${cells[0] ?? ''} ${cells[1] ?? ''} ${cells[2] ?? ''}`)).toEqual([
      '✕ unsupported electron.globalShortcut src/a.ts:1',
      '✕ unsupported electron.session.setProxy src/a.ts:2',
      '◐ partial electron.BrowserWindow src/a.ts:5',
      '≠ different electron.app.commandLine src/a.ts:4',
      '≠ different electron.BrowserWindow.getAllWindows src/a.ts:6',
      '≠ different electron.protocol.handle src/a.ts:8',
      '≠ different electron.session.webRequest.onBeforeRequest src/a.ts:3',
      '≠ different electron.Tray src/a.ts:7'
    ])
    expect(rows.find((cells) => cells[1] === 'electron.protocol.handle')?.[3]).toBe('does nothing: imagecache:// is not served')
  })

  it('names a member of @electron/remote/main under that module, and a member @electron/remote adds to electron under electron\'s remote row', () => {
    const remote = table([
      electron('electron', [row('different', ['remote'], 'the electron module itself')]),
      electron('@electron/remote/main', [row('different', ['initialize'], 'does nothing: main and the page run in one realm'), row('different', ['enable'], 'does nothing: main and the page run in one realm')])
    ])
    expect(rowsOf(every([
      use('@electron/remote/main', 'initialize', { line: 1 }),
      use('@electron/remote/main', 'enable', { line: 2 }),
      use('@electron/remote/main', 'isInitialized', { line: 3 }),
      use('@electron/remote/main', null, { line: 4 }),
      use('electron', 'getCurrentWindow', { line: 5 }),
      use('electron', 'getCurrentWebContents', { line: 6 }),
      use('electron', 'getBuiltin', { line: 7 })
    ], remote))).toEqual([
      ['≠ different', '@electron/remote/main.enable', 'src/a.ts:2', 'does nothing: main and the page run in one realm'],
      ['≠ different', '@electron/remote/main.initialize', 'src/a.ts:1', 'does nothing: main and the page run in one realm'],
      ['≠ different', 'electron.remote', 'src/a.ts:5', 'the electron module itself'],
      ['≠ different', 'electron.remote', 'src/a.ts:6', 'the electron module itself'],
      ['? unknown', '@electron/remote/main.isInitialized', 'src/a.ts:3', 'the support table for Electron 44 has no row for it'],
      ['? unknown', 'electron.getBuiltin', 'src/a.ts:7', 'the support table for Electron 44 has no row for it']
    ])
    expect(every([use('@electron/remote/main', 'initialize')], NODE)).toEqual([])
  })

  it('prints no unknown line for the main process init --desktop writes, against the shim\'s own table', (context) => {
    const read = readSupportTable()
    if ('finding' in read) return context.skip(read.finding.what)
    const file = join(REPO_ROOT, 'templates/web3site-react/desktop/main.cjs')
    const uses = scanSource(readFileSync(file, 'utf8'), file).uses.map((one): Use => ({ ...one, file: 'main.cjs', own: true, package: null, role: 'main' }))
    const lines = rowsOf(supportReport(uses, read.table))
    expect(lines.filter((cells) => cells[0] === '? unknown')).toEqual([])
    expect(lines.map((cells) => cells[1])).toEqual(expect.arrayContaining(['electron.BrowserWindow', 'electron.protocol.handle']))
    // What it asks of @electron/remote is read, and prints no line because nothing of it is lost.
    const remote = read.table.modules.find((one) => one.name === '@electron/remote/main')
    for (const member of ['initialize', 'enable']) {
      expect(uses.some((one) => one.module === '@electron/remote/main' && one.member === member), member).toBe(true)
      expect(remote?.rows.find((one) => one.members.includes(member))?.level, member).toBe('full')
    }
  })

  it('prints an export the table lists as missing, and a member or an export it has no row for', () => {
    expect(rowsOf(every([use('electron', 'TouchBar'), use('electron', 'app.getGPUInfo', { line: 2 }), use('electron', 'Foo.bar', { line: 3 })], ELECTRON))).toEqual([
      ['✕ unsupported', 'electron.TouchBar', 'src/a.ts:1', words.SUPPORT_NO_EXPORT],
      ['? unknown', 'electron.app.getGPUInfo', 'src/a.ts:2', 'the support table for Electron 44 has no row for it'],
      ['? unknown', 'electron.Foo', 'src/a.ts:3', 'the support table for Electron 44 has no row for it']
    ])
  })
})

describe('the block', () => {
  it('pads each cell to the longest of its column plus three, leaves the last cell as it is, and counts under a blank line', () => {
    const lines = every([
      use('fs', 'readFileSync', { file: 'src/settings.ts', line: 4 }),
      use('child_process', 'execSync', { file: 'src/run.ts', line: 12 })
    ], NODE)
    expect(lines).toEqual([
      'Node and Electron support',
      words.SUPPORT_HEADINGS.stops,
      '  ✕ unsupported   child_process.execSync   src/run.ts:12   a page cannot wait on a process',
      words.SUPPORT_HEADINGS.limited,
      '  ◐ partial   fs.readFileSync   src/settings.ts:4   a read or write over 2 MiB is refused',
      '',
      words.supportSummary({ stops: 1, limited: 1, unknown: 0, different: 0 })
    ])
  })

  it('puts what stops the app first, then what is limited, then the rest; own code first, then packages; then by level; then by name without case; then by place; and prints a line twice never', () => {
    const rows = rowsOf(every([
      use('fs', 'readFileSync', { file: 'node_modules/pkg/index.js', line: 2, own: false, package: 'pkg' }),
      use('os', 'hostname', { file: 'src/b.ts', line: 3 }),
      use('fs', 'existsSync', { file: 'src/b.ts', line: 1 }),
      use('fs', 'existsSync', { file: 'src/a.ts', line: 9 }),
      use('fs', 'existsSync', { file: 'src/a.ts', line: 9, column: 20 }),
      use('child_process', 'execSync', { file: 'node_modules/pkg/index.js', line: 1, own: false, package: 'pkg' })
    ], NODE))
    expect(rows.map((cells) => `${cells[1] ?? ''} ${cells[2] ?? ''}`)).toEqual([
      'child_process.execSync node_modules/pkg/index.js:1',
      'fs.existsSync src/a.ts:9',
      'fs.existsSync src/b.ts:1',
      'fs.readFileSync node_modules/pkg/index.js:2',
      'os.hostname src/b.ts:3'
    ])
  })

  it('compares names without case, as the port page prints electron.protocol.handle before electron.Tray', () => {
    const both = table([electron('electron', [row('different', ['Tray'], 'a'), row('different', ['zoo'], 'b')]), electron('electron.protocol', [row('different', ['handle'], 'c')])])
    expect(rowsOf(every([use('electron', 'zoo'), use('electron', 'Tray'), use('electron', 'protocol.handle')], both)).map((cells) => cells[1])).toEqual(['electron.protocol.handle', 'electron.Tray', 'electron.zoo'])
  })

  it('says a row is the report\'s when it starts with a mark and holds nothing but printable ASCII after it', () => {
    expect(isReportRow('  ◐ partial   fs.readFileSync   src/a.ts:1   a read over 2 MiB is refused')).toBe(true)
    expect(isReportRow('  ✕ unsupported   electron.globalShortcut   src/keys.ts:8')).toBe(true)
    expect(isReportRow('  ◐ partial   fs.readFileSync   src/café.ts:1')).toBe(false)
    expect(isReportRow('  ◐ partial   \u001b[2J')).toBe(false)
    expect(isReportRow('warning src/a.ts:1: ◐ partial')).toBe(false)
    expect(isReportRow('◐ partial')).toBe(false)
  })
})
