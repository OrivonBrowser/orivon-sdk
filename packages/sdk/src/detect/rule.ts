// The shape of a permission rule, and the pieces most rules are made of. A rule reads the uses of a project and answers the
// permissions they ask for, each with the use that asks first, and a warning for each use whose value the code does not
// write; it also says how the values it found are declared in the manifest.
import type { Capabilities } from '@orivon/contracts'
import type { UseNotes } from './args.ts'
import type { DetectionWarning, Literal, Use } from './types.ts'

/** When detection finds a permission, as the Detected column of the Web3sites page says: always, when the code writes its value, or never. */
export type Detected = 'always' | 'when-written' | 'never'

/** A permission a use asks for: its path in the manifest as the Permissions block prints it, and its value (`null` for one that has none). */
export interface Asked { permission: string, value: string | null }

/** A use whose value the code does not write: what to warn, and the capability whose declaration in orivon.json answers it. */
export interface Unwritten { kind: DetectionWarning['kind'], text: string, path: string }

export type Answer = Asked | Unwritten

export const isUnwritten = (answer: Answer): answer is Unwritten => 'kind' in answer

/** The notes of the arguments of a use that do not fold. */
export type NotesOf = (use: Use) => UseNotes | undefined

export interface PermissionRule {
  /** The permission as the table of the Web3sites page names it. */
  permission: string
  detected: Detected
  /** What each use asks for, with the use: a rule that reads the uses one at a time is made with `eachUse`. */
  read: (uses: readonly Use[], notes: NotesOf) => { use: Use, answer: Answer }[]
  /** The capability that declares the values found, distinct and in order. */
  declare: (asked: readonly Asked[]) => Capabilities
}

/** A rule's `read` that asks `ask` of each use `matches` takes. */
export const eachUse = (matches: (use: Use) => boolean, ask: (use: Use, notes: UseNotes) => readonly Answer[]): PermissionRule['read'] =>
  (uses, notes) => uses.filter(matches).flatMap((use) => ask(use, notes(use) ?? []).map((answer) => ({ use, answer })))

/** A matcher for uses of `module` whose member is one of `members`. */
export const membersOf = (module: string, ...members: string[]) => (use: Use): boolean => use.module === module && use.member !== null && members.includes(use.member)

/** `value` set at the dotted `path`, in the manifest's shape. */
export function atPath (path: string, value: unknown): Capabilities {
  return path.split('.').reduceRight<unknown>((inside, key) => ({ [key]: inside }), value) as Capabilities
}

/** The ends of a port or a range of ports, `6881` or `6881-6889`. */
const endsOf = (value: string): [number, number] => {
  const [low = '', high = low] = value.split('-')
  return [Number(low), Number(high)]
}
const byPort = (a: string, b: string): number => {
  const [[lowA, highA], [lowB, highB]] = [endsOf(a), endsOf(b)]
  return lowA - lowB || highA - highB
}
const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** The values asked for, as one list at `path`: ports and ranges of ports by their first port, anything else by its text. */
export const declareList = (path: string, order: 'port' | 'text' = 'text') => (asked: readonly Asked[]): Capabilities =>
  atPath(path, [...new Set(asked.map((one) => one.value).filter((value) => value !== null))].sort(order === 'port' ? byPort : byText))

type Tree = Record<string, unknown>

const isTree = (value: unknown): value is Tree => typeof value === 'object' && value !== null && !Array.isArray(value)

/** `into` with `from` merged in: objects key by key, lists joined without repeats. */
export function merged (into: Tree, from: Tree): Tree {
  const out: Tree = { ...into }
  for (const [key, value] of Object.entries(from)) {
    const held = out[key]
    out[key] = isTree(held) && isTree(value) ? merged(held, value)
      : Array.isArray(held) && Array.isArray(value) ? [...new Set([...held, ...value])]
        : value
  }
  return out
}

/** The values asked for, one list at each permission they were asked under: a listen's under `local` and under `network`. */
export const declareEach = (order: 'port' | 'text' = 'text') => (asked: readonly Asked[]): Capabilities =>
  [...new Set(asked.map((one) => one.permission))].reduce<Tree>((all, permission) =>
    merged(all, declareList(permission, order)(asked.filter((one) => one.permission === permission)) as Tree), {}) as Capabilities

/** Each permission asked for set to `present`, at its own path. */
export const declarePresent = (present: unknown) => (asked: readonly Asked[]): Capabilities =>
  asked.reduce<Tree>((all, one) => merged(all, atPath(one.permission, present) as Tree), {}) as Capabilities

/** A port as Node takes one: a whole number from 1 to 65535, or a string of digits. */
export function portOf (value: Literal | undefined): string | undefined {
  const number = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : undefined
  return number !== undefined && Number.isInteger(number) && number >= 1 && number <= 65535 ? String(number) : undefined
}

/** An options object folded from the code, or undefined for anything else. */
export const optionsOf = (value: Literal | undefined): Record<string, Literal> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? value : undefined
