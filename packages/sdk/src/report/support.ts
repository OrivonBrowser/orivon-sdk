// The Node and Electron support report: the lines `start` and `build` print for what a site uses that Orivon does not run as
// Node or Electron does. Each use is read against the shim's table (`lookup.ts`). The block is what stops the app, then what is
// limited (a limitation says what is lost and whether it can be lifted), grouped by the sentence that says it, then a line for
// each package, then the count. A use that only works another way loses nothing and is counted, never listed; `full` prints every
// use, those too. It never changes an exit code.
import { columns } from '../detect/table.ts'
import type { Detection, Literal, Use } from '../detect/types.ts'
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'
import { indexOf, verdictOf } from './lookup.ts'
import type { Verdict } from './lookup.ts'
import { grouped } from './support-groups.ts'
import { readSupportTable } from './read-table.ts'
import type { SupportTable } from './support-table.ts'

const LEVEL_ORDER: readonly Verdict['level'][] = ['unsupported', 'security', 'partial', 'unknown', 'different']
/** The modules of the page's own APIs (`fetch`, `navigator`, `orivon`): the table has no row of theirs. */
const PAGE_MODULES = new Set(['web', 'orivon'])
/** The most of a value written in a line. */
const LONGEST_VALUE = 40

/** What a use is to the person who reads the report: it stops the app, loses something, has no row, or works another way. */
export type Kind = 'stops' | 'limited' | 'unknown' | 'different'

export interface Line { verdict: Verdict, use: Use, note: string, kind: Kind }

/** What a report prints and how much of it. */
export interface ReportOptions {
  /** Print a row for every use, those that lose nothing too, in place of the grouped lines. */
  full?: boolean
}

const NODE_MODULES = /(^|\/)node_modules\//

/** Whether the developer wrote `use`: anything outside `node_modules`, a workspace package linked into it as well. */
export const isOwn = (use: Use): boolean => use.own || !NODE_MODULES.test(use.file)

/** `note` with `{0}` as the call's first argument where the code writes it as a value, and as a word for it where it does not. */
function filled (note: string, first: Literal | undefined): string {
  const value = typeof first === 'string' && first !== '' ? first
    : typeof first === 'number' || typeof first === 'boolean' ? String(first)
      : words.FIRST_ARGUMENT_UNWRITTEN
  const shown = value.length > LONGEST_VALUE ? `${value.slice(0, LONGEST_VALUE)}...` : value
  return note.replaceAll('{0}', () => shown)
}

const kindOf = (verdict: Verdict): Kind =>
  verdict.level === 'unknown' ? 'unknown' : verdict.level === 'unsupported' || verdict.fails === true ? 'stops' : verdict.level === 'different' ? 'different' : 'limited'

/**
 * What a row says of a use: what is lost and whether it can be lifted where it is a limitation, the table's short words otherwise.
 * Short words that name the call's own argument stay: they say more of this use than the row's sentence does.
 */
export function noteOf (verdict: Verdict, kind: Kind, first: Literal | undefined): string {
  const limit = (kind === 'stops' || kind === 'limited') && !verdict.note.includes('{0}') ? verdict.limit : undefined
  const note = filled(limit ?? verdict.note, first)
  const lifted = kind === 'stops' || kind === 'limited' ? verdict.fix : undefined
  return lifted === undefined ? note : `${note} (${words.SUPPORT_FIXES[lifted]})`
}

export const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** By kind, own code first, then by level, by name compared without case, then by place. */
function byOrder (a: Line, b: Line): number {
  return KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) ||
    Number(isOwn(b.use)) - Number(isOwn(a.use)) ||
    LEVEL_ORDER.indexOf(a.verdict.level) - LEVEL_ORDER.indexOf(b.verdict.level) ||
    compare(a.verdict.name.toLowerCase(), b.verdict.name.toLowerCase()) || compare(a.verdict.name, b.verdict.name) ||
    compare(a.use.file, b.use.file) || a.use.line - b.use.line
}

const KINDS: readonly Kind[] = ['stops', 'limited', 'different', 'unknown']

/** The cells of a line: every value from the project or the table by its code points, so only the mark is not plain ASCII. */
export function cellsOf (level: Verdict['level'], name: string, place: string, note: string): string[] {
  const cells = [words.SUPPORT_LEVEL_CELLS[level], name, place, note]
  return cells.filter((cell, at) => at < 3 || cell !== '').map((cell, at) => (at === 0 ? cell : words.withCodePoints(cell)))
}

/** Every use, each under its own kind: the block `full` prints. */
function everyUse (lines: readonly Line[]): string[] {
  const seen = new Set<string>()
  const block: string[] = []
  for (const kind of KINDS) {
    const rows = lines.filter((line) => line.kind === kind)
      .map((line) => cellsOf(line.verdict.level, line.verdict.name, `${line.use.file}:${String(line.use.line)}`, line.note))
      .filter((cells) => {
        const key = cells.join('\n')
        return !seen.has(key) && seen.add(key) !== undefined
      })
    if (rows.length > 0) block.push(words.SUPPORT_HEADINGS[kind], ...columns(rows))
  }
  return block
}

/** The names of each kind, counted once however often each is called. */
function counts (lines: readonly Line[]): Record<Kind, number> {
  const count = (kind: Kind): number => new Set(lines.filter((line) => line.kind === kind).map((line) => line.verdict.name)).size
  return { stops: count('stops'), limited: count('limited'), unknown: count('unknown'), different: count('different') }
}

/**
 * The report's lines for `uses` read against `table`: none when no use stops the app, is limited or has no row, unless `options.full`,
 * which prints a row for every use, and a use printed twice on one line is one line. The count under the block is of the
 * functions, each once.
 */
export function supportReport (uses: readonly Use[], table: SupportTable, options: ReportOptions = {}): string[] {
  const index = indexOf(table)
  const lines: Line[] = []
  for (const use of uses) {
    const verdict = verdictOf(index, use)
    if (verdict === undefined) continue
    const kind = kindOf(verdict)
    lines.push({ verdict, use, kind, note: noteOf(verdict, kind, use.args[0]) })
  }
  lines.sort(byOrder)
  const count = counts(lines)
  const full = options.full === true
  if (lines.length === 0 || (!full && count.stops + count.limited + count.unknown === 0)) return []
  const block = full ? { lines: everyUse(lines), more: false } : grouped(lines)
  return [
    words.SUPPORT_TITLE,
    ...block.lines,
    '',
    words.supportSummary(count),
    ...(!full && (block.more || count.different > 0) ? [words.SUPPORT_FULL_HINT] : [])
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
