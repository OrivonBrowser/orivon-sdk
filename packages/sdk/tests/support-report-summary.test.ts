// What the support report prints by default, what stops the app first and then what is limited, each limitation once with what is
// lost and whether it can be lifted, one line for each package and nothing about a call that only works another way; and what
// `full` prints in its place, every use.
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
const row = (level: SupportLevel, members: string[], report: string, more: Partial<SupportRow> = {}): SupportRow => ({ level, members, note: '', report, ...more })
const node = (name: string, rows: SupportRow[]): SupportModule => ({ runtime: 'node', name, about: '', rows })
const MANY = Array.from({ length: 20 }, (_, at) => `m${String(at)}`)
const TABLE: SupportTable = {
  schema: 1,
  node: '24.11.1',
  electron: '44',
  modules: [
    node('fs', [
      row('partial', ['statSync', 'lstatSync'], 'made up', { limit: 'The owner of a file is made up.', fix: 'core' }),
      row('different', ['writeFile'], 'missing folders are created'),
      row('unsupported', ['symlinkSync'], 'no links', { limit: 'No link can be made.', fix: 'browser' })
    ]),
    node('os', [row('partial', ['hostname'], 'a fixed placeholder', { limit: 'The host name is fixed.', fix: 'rule', behaviour: 'inert' })]),
    node('tls', [row('security', ['connect'], 'minVersion is dropped')]),
    node('big', MANY.map((member, at) => row('partial', [member], '', { limit: `Loses thing ${String(at)}.`, fix: 'can' })))
  ],
  missing: { node: [], electron: [] }
}

/** The indented lines of a block, each as its cells (the cells of a row are three spaces or more apart) joined by ` | `. */
const shown = (lines: readonly string[]): string[] => lines.filter((line) => line.startsWith('  ')).map((line) => line.trim().split(/ {3,}/).join(' | '))

describe('the report by default', () => {
  it('says what stops the app, then each limitation once with its functions, what is lost and whether it can be lifted', () => {
    const lines = supportReport([
      use('fs', 'statSync', { line: 1 }), use('fs', 'lstatSync', { line: 2 }), use('fs', 'writeFile', { line: 3 }), use('fs', 'symlinkSync', { line: 4 })
    ], TABLE)
    expect(lines).toEqual([
      words.SUPPORT_TITLE,
      words.SUPPORT_HEADINGS.stops,
      '  ✕ unsupported   fs.symlinkSync   src/a.ts:4   No link can be made. (no browser can do it)',
      words.SUPPORT_HEADINGS.limited,
      '  ◐ partial   fs.lstatSync, statSync   src/a.ts:2 +1   The owner of a file is made up. (needs a change in Orivon)',
      '',
      '1 function stops the app, 2 limited, 1 works another way and loses nothing',
      words.SUPPORT_FULL_HINT
    ])
  })

  it('says nothing of a call that only works another way, and lists it with --full', () => {
    const uses = [use('fs', 'writeFile')]
    expect(supportReport(uses, TABLE)).toEqual([])
    expect(supportReport(uses, TABLE, { full: true })).toContain(words.SUPPORT_HEADINGS.different)
  })

  it('puts a call that does nothing first, then a weaker protection, then the most called', () => {
    const lines = supportReport([
      use('fs', 'statSync', { line: 1 }), use('fs', 'statSync', { line: 2 }), use('tls', 'connect', { line: 3 }), use('os', 'hostname', { line: 4 })
    ], TABLE)
    expect(shown(lines).slice(1).map((line) => line.split(' | ')[1])).toEqual(['os.hostname', 'tls.connect', 'fs.statSync'])
  })

  it('counts the limitations past the first twelve, and gives a package one line', () => {
    const lines = supportReport([
      ...MANY.map((member, at) => use('big', member, { line: at + 1 })),
      ...MANY.slice(0, 3).map((member) => inside('dep', 'big', member))
    ], TABLE)
    expect(lines.filter((line) => line.startsWith('  ◐'))).toHaveLength(12)
    expect(lines).toContain(`  ${words.supportMoreLimitations(8)}`)
    expect(lines).toContain('  dep: 3 functions limited')
    expect(lines).toContain('0 functions stop the app, 20 limited')
  })

  it('lists a package\'s call that stops the app, counts its calls with no row, and takes a linked workspace package for the developer\'s own', () => {
    const lines = supportReport([
      inside('webtorrent', 'fs', 'symlinkSync'), inside('webtorrent', 'fs', 'statSync'), inside('webtorrent', 'fs', 'noSuchMember'),
      use('os', 'hostname', { file: 'packages/kit/index.js', own: false, package: '@acme/kit' })
    ], TABLE)
    expect(shown(lines).filter((line) => line.includes('webtorrent'))).toEqual([
      '✕ unsupported | fs.symlinkSync | node_modules/webtorrent/index.js:1 | No link can be made. (no browser can do it)',
      'webtorrent: 1 function limited and 1 with no row in the support table'
    ])
    expect(shown(lines)).toContain('◐ partial | os.hostname | packages/kit/index.js:1 | The host name is fixed. (Orivon refuses it on purpose)')
  })

  it('shows the name of a package by its code points', () => {
    expect(supportReport([inside('café', 'fs', 'statSync')], TABLE)).toContain('  caf<U+00E9>: 1 function limited')
  })
})

describe('the full report', () => {
  it('prints every use of every package under its own part, with what is lost, and no package line and no hint', () => {
    const lines = supportReport([use('os', 'hostname'), inside('ws', 'tls', 'connect'), inside('ws', 'fs', 'writeFile')], TABLE, { full: true })
    expect(shown(lines).filter((line) => line.includes(' | '))).toEqual([
      '◐ partial | os.hostname | src/a.ts:1 | The host name is fixed. (Orivon refuses it on purpose)',
      '! security | tls.connect | node_modules/ws/index.js:1 | minVersion is dropped',
      '≠ different | fs.writeFile | node_modules/ws/index.js:1 | missing folders are created'
    ])
    expect(lines).not.toContain(words.SUPPORT_FULL_HINT)
  })
})
