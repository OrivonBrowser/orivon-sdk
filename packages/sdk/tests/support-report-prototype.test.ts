// What the support report leaves out: no `? unknown` line for a name every object or function has (`call`, `hasOwnProperty`), which is no
// member of a module the table could have a row for.
import { describe, expect, it } from 'vitest'
import type { Use } from '../src/detect/types.ts'
import * as words from '../src/words.ts'
import { supportReport } from '../src/report/support.ts'
import type { SupportLevel, SupportModule, SupportRow, SupportTable } from '../src/report/support-table.ts'

const use = (module: string, member: string | null, more: Partial<Use> = {}): Use =>
  ({ module, member, args: [], file: 'src/a.ts', line: 1, column: 1, own: true, package: null, role: 'page', ...more })
const row = (level: SupportLevel, members: string[], report: string): SupportRow => ({ level, members, note: '', report })
const node = (name: string, rows: SupportRow[]): SupportModule => ({ runtime: 'node', name, about: '', rows })
const electron = (name: string, rows: SupportRow[]): SupportModule => ({ runtime: 'electron', name, about: '', rows })
const table = (modules: SupportModule[]): SupportTable => ({ schema: 1, node: '24.11.1', electron: '44', modules, missing: { node: [], electron: [] } })

/** The cells of each indented line of a report, three spaces or more apart. */
const cellsOf = (lines: readonly string[]): string[][] => lines.filter((line) => line.startsWith('  ')).map((line) => line.trim().split(/ {3,}/)).filter((cells) => cells.length > 1)

describe('a name read off a prototype', () => {
  const MODULES = table([
    node('buffer', [row('different', ['from'], 'a copy, not a view')]),
    node('stream', [row('partial', ['Readable'], 'no file descriptors')]),
    electron('electron', [row('different', ['Tray'], 'does nothing: a tab has no tray icon')]),
    electron('electron.app', [row('different', ['getPath'], 'only userData answers')]),
    electron('@electron/remote/main', [row('different', ['initialize'], 'does nothing')])
  ])
  const METHODS = ['call', 'apply', 'bind', 'hasOwnProperty', 'isPrototypeOf', 'propertyIsEnumerable', 'toString', 'toLocaleString', 'valueOf', 'constructor']

  it('prints no unknown line for a method every object or function has, read off a module of Node', () => {
    for (const name of METHODS) expect(supportReport([use('buffer', name), use('stream', name)], MODULES), name).toEqual([])
  })

  it('prints none for such a name read off an export of Electron or of @electron/remote/main either, and still names an export the table has no row for', () => {
    for (const name of ['hasOwnProperty', 'call']) {
      expect(supportReport([use('electron', `app.${name}`), use('electron', name), use('@electron/remote/main', name)], MODULES), name).toEqual([])
    }
    expect(cellsOf(supportReport([use('electron', 'Foo.call')], MODULES, { full: true }))).toEqual([['? unknown', 'electron.Foo', 'src/a.ts:1', 'the support table for Electron 44 has no row for it']])
  })

  it('still prints a name that is no method of Object or Function, a data property such as name among them, and a row the table has under such a name', () => {
    const lines = supportReport([use('buffer', 'hasOwnPropertyy'), use('electron', 'app.name', { line: 2 }), use('buffer', 'name', { line: 3 }), use('buffer', 'toString', { line: 4 })], table([
      node('buffer', [row('partial', ['toString'], 'only utf8')]),
      electron('electron.app', [row('different', ['getPath'], 'only userData answers')])
    ]), { full: true })
    expect(cellsOf(lines).map((cells) => `${cells[0] ?? ''} ${cells[1] ?? ''}`)).toEqual(['◐ partial buffer.toString', '? unknown buffer.hasOwnPropertyy', '? unknown buffer.name', '? unknown electron.app.name'])
  })

  it('counts nothing for the names it leaves out', () => {
    expect(supportReport([use('buffer', 'from'), use('buffer', 'hasOwnProperty'), use('stream', 'call')], MODULES, { full: true }).at(-1)).toBe(words.supportSummary({ stops: 0, limited: 0, unknown: 0, different: 1 }))
  })
})
