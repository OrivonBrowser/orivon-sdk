// The report's block by default, from its lines in order (`support.ts`): what stops the app, then what is limited in the
// developer's own code, each limitation once with the functions it is of and the first place, the calls that do nothing and the
// weaker protections first; then one line for each package, and the calls the table has no row for. What does not fit is counted.
import { columns } from '../detect/table.ts'
import * as words from '../words.ts'
import { cellsOf, compare, isOwn } from './support.ts'
import type { Line } from './support.ts'

/** The most limitations, unknown calls and packages listed before the rest are counted. */
const LIMITATIONS = 12
const UNKNOWN = 5
const PACKAGES = 8
/** The most functions named in one line. */
const NAMED = 3

/** The lines of one group: what stops, or is limited, by one sentence. */
type Group = Line[]

/** `lines` grouped by level and by what each says, in the order they come. */
function groupsOf (lines: readonly Line[]): Group[] {
  const groups = new Map<string, Group>()
  for (const line of lines) {
    const key = `${line.verdict.level}\n${line.note}`
    const group = groups.get(key)
    if (group === undefined) groups.set(key, [line])
    else group.push(line)
  }
  return [...groups.values()]
}

/** The names, the first few of them: `child_process.exec, spawn, +2`. */
function namesOf (names: readonly string[]): string {
  const [first = '', ...rest] = names
  const module = first.slice(0, first.lastIndexOf('.') + 1)
  const short = [first, ...rest.map((name) => (module !== '' && name.startsWith(module) ? name.slice(module.length) : name))]
  return short.length > NAMED ? `${short.slice(0, NAMED).join(', ')}, +${String(short.length - NAMED)}` : short.join(', ')
}

/** One row of a group: its names, its first place with how many more there are, what it says. */
function rowOf (group: Group): string[] {
  const [first] = group as [Line]
  const names = [...new Set(group.map((line) => line.verdict.name))]
  const places = [...new Set(group.map((line) => `${line.use.file}:${String(line.use.line)}`))]
  const more = places.length > 1 ? ` +${String(places.length - 1)}` : ''
  return cellsOf(first.verdict.level, namesOf(names), `${places[0] ?? ''}${more}`, first.note)
}

/** A call that does nothing and says nothing comes first, then a weaker protection, then the most called. */
const byWeight = (a: Group, b: Group): number =>
  Number(b[0]?.verdict.silent === true) - Number(a[0]?.verdict.silent === true) ||
  Number(b[0]?.verdict.level === 'security') - Number(a[0]?.verdict.level === 'security') ||
  b.length - a.length

/** The first `most` of `groups` as rows, and a line that counts the others. */
function some (groups: readonly Group[], most: number, rest: (count: number) => string): { lines: string[], more: boolean } {
  const left = groups.length - most
  return { lines: [...columns(groups.slice(0, most).map(rowOf)), ...(left > 0 ? [`  ${rest(left)}`] : [])], more: left > 0 }
}

/** One line for each package: how many of its functions are limited and how many the table has no row for, the most first. */
function packagesOf (lines: readonly Line[]): { lines: string[], more: boolean } {
  const packages = new Map<string, { limited: Set<string>, unknown: Set<string> }>()
  for (const { verdict, use, kind } of lines) {
    const name = use.package ?? use.file
    const held = packages.get(name) ?? { limited: new Set<string>(), unknown: new Set<string>() }
    held[kind === 'unknown' ? 'unknown' : 'limited'].add(verdict.name)
    packages.set(name, held)
  }
  const sorted = [...packages].sort(([a, x], [b, y]) => y.limited.size - x.limited.size || compare(a.toLowerCase(), b.toLowerCase()) || compare(a, b))
  const left = sorted.length - PACKAGES
  return {
    lines: [
      ...sorted.slice(0, PACKAGES).map(([name, held]) => `  ${words.supportPackageLine(words.withCodePoints(name), held.limited.size, held.unknown.size)}`),
      ...(left > 0 ? [`  ${words.supportMorePackages(left)}`] : [])
    ],
    more: sorted.length > 0
  }
}

/** The block by default, and whether it leaves anything out that `--full` prints. */
export function grouped (lines: readonly Line[]): { lines: string[], more: boolean } {
  const stops = groupsOf(lines.filter((line) => line.kind === 'stops'))
  const limited = groupsOf(lines.filter((line) => line.kind === 'limited' && isOwn(line.use))).sort(byWeight)
  const unknown = groupsOf(lines.filter((line) => line.kind === 'unknown' && isOwn(line.use)))
  const inPackages = lines.filter((line) => (line.kind === 'limited' || line.kind === 'unknown') && !isOwn(line.use))
  const block: string[] = []
  let more = false
  const add = (heading: string, part: { lines: string[], more: boolean }): void => {
    if (part.lines.length === 0) return
    block.push(heading, ...part.lines)
    more ||= part.more
  }
  add(words.SUPPORT_HEADINGS.stops, { lines: columns(stops.map(rowOf)), more: false })
  add(words.SUPPORT_HEADINGS.limited, some(limited, LIMITATIONS, words.supportMoreLimitations))
  add(words.SUPPORT_HEADINGS.packages, packagesOf(inPackages))
  add(words.SUPPORT_HEADINGS.unknown, some(unknown, UNKNOWN, words.supportMoreUnknown))
  // A row that folds several places into `+n` leaves them to `--full` as well.
  more ||= [...stops, ...limited.slice(0, LIMITATIONS), ...unknown.slice(0, UNKNOWN)].some((group) => new Set(group.map((line) => `${line.use.file}:${String(line.use.line)}`)).size > 1)
  return { lines: block, more }
}
