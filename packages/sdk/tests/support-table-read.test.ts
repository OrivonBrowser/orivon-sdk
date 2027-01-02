// Reading the shim's support table: the table of the shim at `shimRoot()`, checked against its schema, and the one finding
// that says the report was skipped when there is no table to read, never a throw.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Detection, Use } from '../src/detect/types.ts'
import { readSupportTable, supportTableOf } from '../src/report/read-table.ts'
import { supportReportOf } from '../src/report/support.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'

const TABLE = {
  schema: 1,
  node: '24.11.1',
  electron: '44',
  modules: [
    { runtime: 'node', name: 'fs', about: 'Files', rows: [{ level: 'partial', members: ['readFileSync'], note: 'Works.', report: 'a read over 2 MiB is refused', absent: false }] },
    { runtime: 'electron', name: 'electron.app', about: 'The application', rows: [{ members: ['quit'], note: 'Does nothing.', report: 'does nothing', behaviour: 'inert', kind: 'static', returns: null, events: ['ready'], side: 'main' }] }
  ],
  missing: { node: ['cluster'], electron: [] }
}

/**
 * A folder that is the shim package as far as the table goes: its package.json, exporting `./*.json` from `src/shim/` as the
 * shim does (or not at all), and `src/shim/support.json` when `table` is given. An empty `support.json` at the root is never read.
 */
function shimWith (table?: unknown, exported = true): string {
  const folder = temporary()
  writeFileSync(join(folder, 'package.json'), JSON.stringify({ name: 'orivon-shim', version: '0.0.0', exports: exported ? { './*.json': './src/shim/*.json' } : { '.': './index.js' } }))
  writeFileSync(join(folder, 'support.json'), '')
  if (table !== undefined) {
    mkdirSync(join(folder, 'src', 'shim'), { recursive: true })
    writeFileSync(join(folder, 'src', 'shim', 'support.json'), typeof table === 'string' ? table : JSON.stringify(table))
  }
  return folder
}

const use = (module: string, member: string | null): Use => ({ module, member, args: [], file: 'src/a.ts', line: 1, column: 1, own: true, package: null, role: 'page' })
const detection = (uses: Use[]): Detection => ({ uses, rows: [], capabilities: {}, warnings: [] })
const skipped = (reason: string): { finding: { level: string, file: string, what: string } } => ({ finding: { level: 'warning', file: 'orivon-shim/support.json', what: words.supportSkipped(reason) } })

describe('the table of the shim', () => {
  it('is read from the file the shim exports as support.json, each Electron row\'s level given by its behaviour when it writes none', () => {
    const read = readSupportTable({ ORIVON_SHIM_ROOT: shimWith(TABLE) })
    if ('finding' in read) throw new Error(read.finding.what)
    expect(read.table.modules[0]?.rows[0]?.level).toBe('partial')
    expect(read.table.modules[1]?.rows[0]).toMatchObject({ level: 'different', behaviour: 'inert', members: ['quit'] })
    expect(read.table.missing).toEqual({ node: ['cluster'], electron: [] })
  })

  it('takes every level a behaviour gives', () => {
    const levels = ['works', 'partial', 'different', 'inert', 'rejects', 'throws'].map((behaviour) => {
      const table = supportTableOf({ ...TABLE, modules: [{ runtime: 'electron', name: 'electron', about: '', rows: [{ members: ['x'], note: '', report: '', behaviour }] }] })
      return typeof table === 'string' ? table : table.modules[0]?.rows[0]?.level
    })
    expect(levels).toEqual(['full', 'partial', 'different', 'different', 'unsupported', 'unsupported'])
  })
})

describe('a table that cannot be read is one finding, and no throw', () => {
  it('when the shim has no support.json', () => {
    const root = shimWith(undefined)
    expect(readSupportTable({ ORIVON_SHIM_ROOT: root })).toEqual(skipped(words.supportTableAbsent(root)))
    const closed = shimWith(TABLE, false)
    expect(readSupportTable({ ORIVON_SHIM_ROOT: closed })).toEqual(skipped(words.supportTableAbsent(closed)))
  })

  it('when the table is of another schema version', () => {
    expect(readSupportTable({ ORIVON_SHIM_ROOT: shimWith({ ...TABLE, schema: 2 }) })).toEqual(skipped(words.supportTableSchema(2)))
  })

  it('when the file is not JSON', () => {
    const read = readSupportTable({ ORIVON_SHIM_ROOT: shimWith('{ not json') })
    expect('finding' in read && read.finding.what).toMatch(/^the Node and Electron support report was skipped: support\.json cannot be read: /)
  })

  it('when a row is not one of the schema, naming where', () => {
    const bad = { ...TABLE, modules: [{ ...TABLE.modules[0], rows: [{ level: 'great', members: ['readFileSync'], note: '', report: '' }] }] }
    expect(readSupportTable({ ORIVON_SHIM_ROOT: shimWith(bad) })).toEqual(skipped(words.supportTableNotTable('modules[0].rows[0].level', 'a level')))
    expect(supportTableOf({ ...TABLE, missing: { node: [] } })).toBe(words.supportTableNotTable('missing.electron', 'a list of names'))
    expect(supportTableOf({ ...TABLE, modules: [{ ...TABLE.modules[0], runtime: 'deno' }] })).toBe(words.supportTableNotTable('modules[0].runtime', 'node or electron'))
    for (const behaviour of ['teleports', 'constructor']) {
      expect(supportTableOf({ ...TABLE, modules: [{ ...TABLE.modules[1], rows: [{ members: ['quit'], note: '', report: '', behaviour }] }] })).toBe(words.supportTableNotTable('modules[0].rows[0].behaviour', 'a behaviour'))
    }
    expect(supportTableOf({ ...TABLE, modules: [{ ...TABLE.modules[0], rows: [{ level: 'full', members: [1], note: '', report: '' }] }] })).toBe(words.supportTableNotTable('modules[0].rows[0].members', 'a list of names'))
  })

  it('when there is no shim where the variable points', () => {
    const folder = temporary()
    expect(readSupportTable({ ORIVON_SHIM_ROOT: folder })).toEqual(skipped(words.shimRootNotShim('ORIVON_SHIM_ROOT', folder)))
  })
})

describe('the report of a detection', () => {
  it('is skipped with one finding when the table cannot be read, and prints no line', () => {
    const env = { ORIVON_SHIM_ROOT: shimWith(undefined) }
    expect(supportReportOf(detection([use('fs', 'readFileSync'), use('os', 'hostname')]), env)).toEqual({ lines: [], findings: [skipped(words.supportTableAbsent(env.ORIVON_SHIM_ROOT)).finding] })
  })

  it('reads no table when no use names a module of Node or Electron', () => {
    expect(supportReportOf(detection([use('web', 'fetch'), use('orivon', 'getStandards')]), { ORIVON_SHIM_ROOT: temporary() })).toEqual({ lines: [], findings: [] })
  })

  it('is the block of what the table says', () => {
    expect(supportReportOf(detection([use('fs', 'readFileSync')]), { ORIVON_SHIM_ROOT: shimWith(TABLE) })).toEqual({
      lines: [words.SUPPORT_TITLE, words.SUPPORT_HEADINGS.limited, '  ◐ partial   fs.readFileSync   src/a.ts:1   a read over 2 MiB is refused', '', '0 functions stop the app, 1 limited'],
      findings: []
    })
  })
})
