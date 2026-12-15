// The Node and Electron support report: the lines `start` and `build` print for what a site uses that Orivon does not run as
// Node or Electron does. Each use is read against the shim's table (`lookup.ts`); the block is its title, a row for each use that
// matters (the level, the name, the place, the row's words), one line for what a package does a little differently, and the count
// under them. A use matters when the developer wrote it or when it does not work at all; `full` prints every one. It never changes an
// exit code.
import { columns } from '../detect/table.ts'
import type { Detection, Literal, Use } from '../detect/types.ts'
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'
import { indexOf, verdictOf } from './lookup.ts'
import type { Verdict } from './lookup.ts'
import { readSupportTable } from './read-table.ts'
import type { SupportTable } from './support-table.ts'

const LEVEL_ORDER: readonly Verdict['level'][] = ['unsupported', 'partial', 'different', 'security', 'unknown']
/** The modules of the page's own APIs (`fetch`, `navigator`, `orivon`): the table has no row of theirs. */
const PAGE_MODULES = new Set(['web', 'orivon'])
/** The most of a value written in a line. */
const LONGEST_VALUE = 40

interface Line { verdict: Verdict, use: Use, note: string }

/** What a report prints and how much of it. */
export interface ReportOptions {
  /** Print a row for every use, a package's too, in place of one line for the rest of each package. */
  full?: boolean
}

const NODE_MODULES = /(^|\/)node_modules\//

/** Whether the developer wrote `use`: anything outside `node_modules`, a workspace package linked into it as well. */
const isOwn = (use: Use): boolean => use.own || !NODE_MODULES.test(use.file)

/** `note` with `{0}` as the call's first argument where the code writes it as a value, and as a word for it where it does not. */
function filled (note: string, first: Literal | undefined): string {
  const value = typeof first === 'string' && first !== '' ? first
    : typeof first === 'number' || typeof first === 'boolean' ? String(first)
      : words.FIRST_ARGUMENT_UNWRITTEN
  const shown = value.length > LONGEST_VALUE ? `${value.slice(0, LONGEST_VALUE)}...` : value
  return note.replaceAll('{0}', () => shown)
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** Own code first, then packages; by level; by name compared without case; then by place. */
function byOrder (a: Line, b: Line): number {
  return Number(isOwn(b.use)) - Number(isOwn(a.use)) ||
    LEVEL_ORDER.indexOf(a.verdict.level) - LEVEL_ORDER.indexOf(b.verdict.level) ||
    compare(a.verdict.name.toLowerCase(), b.verdict.name.toLowerCase()) || compare(a.verdict.name, b.verdict.name) ||
    compare(a.use.file, b.use.file) || a.use.line - b.use.line
}

/** The cells of a line: every value from the project or the table by its code points, so only the mark is not plain ASCII. */
function cellsOf (line: Line): string[] {
  const cells = [words.SUPPORT_LEVEL_CELLS[line.verdict.level], line.verdict.name, `${line.use.file}:${String(line.use.line)}`, line.note]
  return cells.filter((cell, at) => at < 3 || cell !== '').map((cell, at) => (at === 0 ? cell : words.withCodePoints(cell)))
}

/** What a package does a little differently, as the line that stands for the lines left out: the functions that work differently, and the ones the table has no row for. */
function packageLines (left: readonly Line[]): string[] {
  const packages = new Map<string, { differ: Set<string>, unknown: Set<string> }>()
  for (const { verdict, use } of left) {
    const name = use.package ?? use.file
    const held = packages.get(name) ?? { differ: new Set<string>(), unknown: new Set<string>() }
    held[verdict.level === 'unknown' ? 'unknown' : 'differ'].add(verdict.name)
    packages.set(name, held)
  }
  return [...packages].sort(([a], [b]) => compare(a.toLowerCase(), b.toLowerCase()) || compare(a, b))
    .map(([name, held]) => `  ${words.supportPackageLine(words.withCodePoints(name), held.differ.size, held.unknown.size)}`)
}

/**
 * The report's lines for `uses` read against `table`: none when no use has a line. A use printed twice on one line is one line.
 * Unless `options.full`, a row is printed for each use in the developer's own code and for each that does not work at all, and a
 * package's other uses are one line each; the count under the block is of all of them.
 */
export function supportReport (uses: readonly Use[], table: SupportTable, options: ReportOptions = {}): string[] {
  const index = indexOf(table)
  const lines: Line[] = []
  for (const use of uses) {
    const verdict = verdictOf(index, use)
    if (verdict !== undefined) lines.push({ verdict, use, note: filled(verdict.note, use.args[0]) })
  }
  const seen = new Set<string>()
  const kept: { line: Line, cells: string[] }[] = []
  for (const line of lines.sort(byOrder)) {
    const cells = cellsOf(line)
    const key = cells.join('\n')
    if (seen.has(key)) continue
    seen.add(key)
    kept.push({ line, cells })
  }
  if (kept.length === 0) return []
  const unsupported = kept.filter(({ cells }) => cells[0] === words.SUPPORT_LEVEL_CELLS.unsupported).length
  const printed: string[][] = []
  const left: Line[] = []
  for (const { line, cells } of kept) {
    if (options.full === true || isOwn(line.use) || line.verdict.level === 'unsupported') printed.push(cells)
    else left.push(line)
  }
  return [
    words.SUPPORT_TITLE,
    ...columns(printed),
    ...packageLines(left),
    '',
    words.supportSummary(unsupported, kept.length - unsupported),
    ...(left.length === 0 ? [] : [words.SUPPORT_FULL_HINT])
  ]
}

/**
 * The report of what `detection` found, read against the table of the shim at `shimRoot(env)`. A table that cannot be read is
 * one finding and no line. The table is read only when a use names a module of Node or Electron.
 */
export function supportReportOf (detection: Detection, env: NodeJS.ProcessEnv = process.env, options: ReportOptions = {}): { lines: string[], findings: Finding[] } {
  const uses = detection.uses.filter((use) => !PAGE_MODULES.has(use.module))
  if (uses.length === 0) return { lines: [], findings: [] }
  const read = readSupportTable(env)
  return 'finding' in read ? { lines: [], findings: [read.finding] } : { lines: supportReport(uses, read.table, options), findings: [] }
}

/**
 * Whether `line` is a row as `supportReport` writes it: two spaces, the cell of a level, and nothing after it but printable
 * ASCII. `start` shows every other line's characters that are not plain ASCII by their code points, and such a row as it is.
 */
export function isReportRow (line: string): boolean {
  const cell = Object.values(words.SUPPORT_LEVEL_CELLS).find((one) => line.startsWith(`  ${one}   `))
  if (cell === undefined) return false
  const rest = line.slice(2 + cell.length)
  return words.withCodePoints(rest) === rest
}
