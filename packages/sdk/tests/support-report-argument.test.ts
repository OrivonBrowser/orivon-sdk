// The word the support report puts in a note that names the call's first argument, where the code does not write the argument as a value.
import { describe, expect, it } from 'vitest'
import type { Use } from '../src/detect/types.ts'
import { readSupportTable } from '../src/report/read-table.ts'
import { isReportRow, supportReport } from '../src/report/support.ts'
import type { SupportLevel, SupportModule, SupportRow, SupportTable } from '../src/report/support-table.ts'
import * as words from '../src/words.ts'

const use = (module: string, member: string | null, more: Partial<Use> = {}): Use =>
  ({ module, member, args: [], file: 'src/a.ts', line: 1, column: 1, own: true, package: null, role: 'page', ...more })
const row = (level: SupportLevel, members: string[], report: string): SupportRow => ({ level, members, note: '', report })
const node = (name: string, rows: SupportRow[]): SupportModule => ({ runtime: 'node', name, about: '', rows })
const electron = (name: string, rows: SupportRow[]): SupportModule => ({ runtime: 'electron', name, about: '', rows })
const table = (modules: SupportModule[]): SupportTable => ({ schema: 1, node: '24.11.1', electron: '44', modules, missing: { node: [], electron: [] } })

/** The cells of each indented line of a report, three spaces or more apart. */
const cellsOf = (lines: readonly string[]): string[][] => lines.filter((line) => line.startsWith('  ')).map((line) => line.trim().split(/ {3,}/)).filter((cells) => cells.length > 1)

describe('the word for a first argument the code does not write', () => {
  it('is <argument>, which reads as the placeholder it is in each of the six notes', () => {
    const modules = [
      node('fs', [row('different', ['writeFile'], 'missing folders above {0} are created')]),
      node('dns', [row('different', ['lookup'], '{0} must be covered by a permission you hold')]),
      node('crypto', [row('partial', ['createHash'], '{0} is computed in JavaScript, slower than Node'), row('security', ['createCipheriv'], 'not constant-time: {0} runs as JavaScript')]),
      electron('electron.app', [row('different', ['setAsDefaultProtocolClient'], 'the person chooses which site opens {0} links')]),
      electron('electron.protocol', [row('different', ['handle'], 'does nothing: {0}:// is not served')])
    ]
    const uses = [use('fs', 'writeFile'), use('dns', 'lookup'), use('crypto', 'createHash'), use('crypto', 'createCipheriv'), use('electron', 'app.setAsDefaultProtocolClient'), use('electron', 'protocol.handle')]
    const printed = new Map(cellsOf(supportReport(uses, table(modules), { full: true })).map((cells) => [cells[1], cells[3]]))
    expect([...printed]).toEqual(expect.arrayContaining([
      ['fs.writeFile', 'missing folders above <argument> are created'],
      ['dns.lookup', '<argument> must be covered by a permission you hold'],
      ['crypto.createHash', '<argument> is computed in JavaScript, slower than Node'],
      ['crypto.createCipheriv', 'not constant-time: <argument> runs as JavaScript'],
      ['electron.app.setAsDefaultProtocolClient', 'the person chooses which site opens <argument> links'],
      ['electron.protocol.handle', 'does nothing: <argument>:// is not served']
    ]))
    expect(printed.size).toBe(6)
  })

  it('is left for the value where the code writes one, and a row that holds the word is one a terminal shows as it is', () => {
    const protocol = table([electron('electron.protocol', [row('different', ['handle'], 'does nothing: {0}:// is not served')])])
    expect(cellsOf(supportReport([use('electron', 'protocol.handle', { args: ['imagecache', null] })], protocol, { full: true }))[0]?.[3]).toBe('does nothing: imagecache:// is not served')
    const unwritten = supportReport([use('electron', 'protocol.handle')], protocol, { full: true })[2] as string
    expect(unwritten).toContain('<argument>://')
    expect(isReportRow(unwritten)).toBe(true)
    expect(words.FIRST_ARGUMENT_UNWRITTEN).toBe('<argument>')
  })

  it('reads in each note of the shim\'s own table that takes it', (context) => {
    const read = readSupportTable()
    if ('finding' in read) return context.skip(read.finding.what)
    const taking = read.table.modules.flatMap((module) => module.rows.filter((one) => one.report.includes('{0}')).map((one) => ({ module, one })))
    expect(taking.length).toBeGreaterThan(0)
    for (const { module, one } of taking) {
      const member = one.members[0] as string
      const call = module.runtime === 'node' ? use(module.name, member) : use('electron', module.name === 'electron' ? member : `${module.name.replace('electron.', '')}.${member}`)
      const line = cellsOf(supportReport([call], read.table, { full: true })).find((cells) => cells[1]?.endsWith(member))
      const lifted = one.level !== 'different' && one.fix !== undefined ? ` (${words.SUPPORT_FIXES[one.fix]})` : ''
      expect(line?.[3], `${module.name}.${member}`).toBe(`${one.report.replaceAll('{0}', '<argument>')}${lifted}`)
    }
  })
})
