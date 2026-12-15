// What the support report prints by default: every function that does not work at all, every line of the developer's own code, and one
// line for the rest of each package; and what `full` prints in its place, every line.
import { describe, expect, it } from 'vitest'
import type { Use } from '../src/detect/types.ts'
import { supportReport } from '../src/report/support.ts'
import type { SupportLevel, SupportModule, SupportRow, SupportTable } from '../src/report/support-table.ts'
import * as words from '../src/words.ts'

const use = (module: string, member: string | null, more: Partial<Use> = {}): Use =>
  ({ module, member, args: [], file: 'src/a.ts', line: 1, column: 1, own: true, package: null, role: 'page', ...more })
/** A use inside the package `name`, in its file `index.js`. */
const inside = (name: string, module: string, member: string, more: Partial<Use> = {}): Use =>
  use(module, member, { file: `node_modules/${name}/index.js`, own: false, package: name, ...more })
const row = (level: SupportLevel, members: string[], report: string): SupportRow => ({ level, members, note: '', report })
const node = (name: string, rows: SupportRow[]): SupportModule => ({ runtime: 'node', name, about: '', rows })
const TABLE: SupportTable = {
  schema: 1,
  node: '24.11.1',
  electron: '44',
  modules: [
    node('fs', [row('partial', ['readFileSync', 'existsSync'], 'a read or write over 2 MiB is refused'), row('different', ['writeFile'], 'missing folders are created'), row('unsupported', ['symlinkSync'], 'a tab has no links')]),
    node('os', [row('different', ['hostname'], 'answers a fixed placeholder')]),
    node('tls', [row('security', ['connect'], 'minVersion is dropped')]),
    node('child_process', [row('unsupported', ['execSync'], 'a page cannot wait on a process')])
  ],
  missing: { node: [], electron: [] }
}

/** The indented lines of a block, each as its cells (the cells of a row are three spaces or more apart) joined by ` | `. */
const shown = (lines: readonly string[]): string[] => lines.filter((line) => line.startsWith('  ')).map((line) => line.trim().split(/ {3,}/).join(' | '))

const MIXED: Use[] = [
  use('os', 'hostname', { line: 3 }),
  use('fs', 'readFileSync', { line: 1 }),
  use('fs', 'noSuchMember', { line: 2 }),
  inside('webtorrent', 'fs', 'readFileSync', { line: 10 }),
  inside('webtorrent', 'fs', 'readFileSync', { line: 11 }),
  inside('webtorrent', 'fs', 'existsSync', { line: 12 }),
  inside('webtorrent', 'os', 'hostname', { line: 13 }),
  inside('webtorrent', 'fs', 'symlinkSync', { line: 14 }),
  inside('ws', 'tls', 'connect', { line: 5 }),
  inside('@acme/kit', 'fs', 'noSuchMember', { line: 6 })
]

describe('the report by default', () => {
  it('prints every line of the developer\'s own code, every unsupported function wherever it is, and one line for the rest of each package', () => {
    const lines = supportReport(MIXED, TABLE)
    expect(shown(lines)).toEqual([
      '◐ partial | fs.readFileSync | src/a.ts:1 | a read or write over 2 MiB is refused',
      '≠ different | os.hostname | src/a.ts:3 | answers a fixed placeholder',
      '? unknown | fs.noSuchMember | src/a.ts:2 | the support table for Node 24.11.1 has no row for it',
      '✕ unsupported | fs.symlinkSync | node_modules/webtorrent/index.js:14 | a tab has no links',
      '@acme/kit: 1 function has no row in the support table',
      'webtorrent: 3 functions work slightly differently',
      'ws: 1 function works slightly differently'
    ])
    expect([lines[0], ...lines.slice(-3)]).toEqual([words.SUPPORT_TITLE, '', '1 unsupported, 9 to review', words.SUPPORT_FULL_HINT])
  })

  it('counts every line in the summary, the ones it prints and the ones it leaves to the package\'s line', () => {
    const lines = supportReport(MIXED, TABLE)
    expect(lines.at(-2)).toBe(words.supportSummary(1, 9))
    expect(supportReport(MIXED, TABLE, { full: true }).at(-1)).toBe(words.supportSummary(1, 9))
  })

  it('puts a package\'s unsupported lines among the lines it prints, and counts only what it leaves out in the package\'s line', () => {
    const lines = supportReport([inside('webtorrent', 'fs', 'symlinkSync'), inside('webtorrent', 'child_process', 'execSync', { line: 2 }), inside('webtorrent', 'os', 'hostname', { line: 3 })], TABLE)
    expect(shown(lines)).toEqual([
      '✕ unsupported | child_process.execSync | node_modules/webtorrent/index.js:2 | a page cannot wait on a process',
      '✕ unsupported | fs.symlinkSync | node_modules/webtorrent/index.js:1 | a tab has no links',
      'webtorrent: 1 function works slightly differently'
    ])
  })

  it('has no line for a package whose lines are all printed, and no hint when nothing is left out', () => {
    const lines = supportReport([inside('webtorrent', 'fs', 'symlinkSync'), use('os', 'hostname')], TABLE)
    expect(shown(lines)).toEqual([
      '≠ different | os.hostname | src/a.ts:1 | answers a fixed placeholder',
      '✕ unsupported | fs.symlinkSync | node_modules/webtorrent/index.js:1 | a tab has no links'
    ])
    expect(lines.slice(-2)).toEqual(['', '1 unsupported, 1 to review'])
  })

  it('reads the same as the full report where the project\'s own code is all there is', () => {
    const own = [use('os', 'hostname', { line: 3 }), use('fs', 'readFileSync', { line: 1 }), use('fs', 'symlinkSync', { line: 2 })]
    expect(supportReport(own, TABLE)).toEqual(supportReport(own, TABLE, { full: true }))
  })

  it('counts a function once however many times a package calls it, and says what a package calls that the table has no row for', () => {
    const lines = supportReport([
      inside('pkg', 'fs', 'readFileSync', { line: 1 }), inside('pkg', 'fs', 'readFileSync', { line: 2 }), inside('pkg', 'fs', 'noSuchMember', { line: 3 }),
      inside('pkg', 'fs', 'other', { line: 4 }), inside('lone', 'fs', 'existsSync', { line: 1 })
    ], TABLE)
    expect(shown(lines).filter((line) => !line.includes(' | '))).toEqual([
      'lone: 1 function works slightly differently',
      'pkg: 1 function works slightly differently and 2 have no row in the support table'
    ])
  })

  it('takes anything outside node_modules for the developer\'s own code, a workspace package linked into it included', () => {
    const lines = supportReport([use('os', 'hostname', { file: 'packages/kit/index.js', own: false, package: '@acme/kit' }), inside('webtorrent', 'os', 'hostname')], TABLE)
    expect(shown(lines)).toEqual([
      '≠ different | os.hostname | packages/kit/index.js:1 | answers a fixed placeholder',
      'webtorrent: 1 function works slightly differently'
    ])
  })

  it('shows the name of a package by its code points', () => {
    const lines = supportReport([inside('café', 'os', 'hostname')], TABLE)
    expect(lines).toContain('  caf<U+00E9>: 1 function works slightly differently')
  })
})

describe('the full report', () => {
  it('prints every line of every package, as the report did before it had a default, and no package line and no hint', () => {
    const lines = supportReport(MIXED, TABLE, { full: true })
    expect(shown(lines)).toEqual([
      '◐ partial | fs.readFileSync | src/a.ts:1 | a read or write over 2 MiB is refused',
      '≠ different | os.hostname | src/a.ts:3 | answers a fixed placeholder',
      '? unknown | fs.noSuchMember | src/a.ts:2 | the support table for Node 24.11.1 has no row for it',
      '✕ unsupported | fs.symlinkSync | node_modules/webtorrent/index.js:14 | a tab has no links',
      '◐ partial | fs.existsSync | node_modules/webtorrent/index.js:12 | a read or write over 2 MiB is refused',
      '◐ partial | fs.readFileSync | node_modules/webtorrent/index.js:10 | a read or write over 2 MiB is refused',
      '◐ partial | fs.readFileSync | node_modules/webtorrent/index.js:11 | a read or write over 2 MiB is refused',
      '≠ different | os.hostname | node_modules/webtorrent/index.js:13 | answers a fixed placeholder',
      '! security | tls.connect | node_modules/ws/index.js:5 | minVersion is dropped',
      '? unknown | fs.noSuchMember | node_modules/@acme/kit/index.js:6 | the support table for Node 24.11.1 has no row for it'
    ])
    expect(lines.slice(-2)).toEqual(['', '1 unsupported, 9 to review'])
  })
})
