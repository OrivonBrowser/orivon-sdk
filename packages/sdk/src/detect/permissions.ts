// The permissions a site's uses need: one rule for each, as data, and a small matcher that reads the uses through them.
// A rule names the uses it reads, the value one use asks for (or why the code does not say it), and the capability its
// values make in the manifest's shape. A permission whose value the code does not write is a warning with its line.
import type { Capabilities } from '@orivon/contracts'
import * as words from '../words.ts'
import type { DetectionWarning, PermissionRow, Use } from './types.ts'

/** Uses of these modules' members (`null` for the load of the module itself), in the project's own files or anywhere. */
export interface UseMatch { modules: readonly string[], members: readonly (string | null)[], ownOnly: boolean }

/** What one use asks of a rule: a value (`null` for a permission that has none), or a warning that the code does not say it. */
export type Asked = { value: string | null } | { warning: DetectionWarning['kind'], text: string }

export interface PermissionRule {
  /** As the manifest's path reads it, `net.tcp.listen.local`. */
  permission: string
  reads: string
  uses: readonly UseMatch[]
  ask: (use: Use) => Asked
  /** The capability that declares these values, distinct and in the order the rows have them. */
  declare: (values: readonly (string | null)[]) => Capabilities
}

/** The port a `listen` asks for: its first argument, or the `port` of an options object, a whole number from 1 to 65535. */
function listenPort (use: Use): Asked {
  const first = use.args[0]
  const port = typeof first === 'object' && first !== null && !Array.isArray(first) ? first['port'] : first
  const number = typeof port === 'number' ? port : typeof port === 'string' && /^\d+$/.test(port) ? Number(port) : undefined
  if (number !== undefined && Number.isInteger(number) && number >= 1 && number <= 65535) return { value: String(number) }
  return { warning: 'port', text: words.LISTEN_PORT_UNKNOWN }
}

const byNumber = (a: string | null, b: string | null): number => Number(a) - Number(b)

export const PERMISSION_RULES: readonly PermissionRule[] = [
  {
    permission: 'fs',
    reads: words.READS_FS,
    uses: [{ modules: ['fs', 'fs/promises'], members: [null], ownOnly: true }],
    ask: () => ({ value: null }),
    declare: () => ({ fs: {} })
  },
  {
    permission: 'net.tcp.listen.local',
    reads: words.READS_TCP_LISTEN_LOCAL,
    uses: [{ modules: ['net', 'http', 'https'], members: ['Server.listen'], ownOnly: false }],
    ask: listenPort,
    declare: (ports) => ({ net: { tcp: { listen: { local: ports.filter((port) => port !== null).sort(byNumber) } } } })
  }
]

/** By file, then line, then column: the order rows and warnings are read and printed in. */
export function byPlace (a: { file: string, line: number, column?: number }, b: { file: string, line: number, column?: number }): number {
  if (a.file !== b.file) return a.file < b.file ? -1 : 1
  return a.line - b.line || (a.column ?? 0) - (b.column ?? 0)
}

const matches = (rule: PermissionRule, use: Use): boolean =>
  rule.uses.some((match) => (use.own || !match.ownOnly) && match.modules.includes(use.module) && match.members.includes(use.member))

type Tree = Record<string, unknown>

const isTree = (value: unknown): value is Tree => typeof value === 'object' && value !== null && !Array.isArray(value)

/** `into` with `from` merged in: objects key by key, lists joined without repeats. */
function merged (into: Tree, from: Tree): Tree {
  const out: Tree = { ...into }
  for (const [key, value] of Object.entries(from)) {
    const held = out[key]
    out[key] = isTree(held) && isTree(value) ? merged(held, value)
      : Array.isArray(held) && Array.isArray(value) ? [...new Set([...held, ...value])]
        : value
  }
  return out
}

/** The permission rows, the capabilities that declare them and the warnings, from `uses`: a row for each distinct value, where it is first used. */
export function permissionsOf (uses: readonly Use[]): { rows: PermissionRow[], capabilities: Capabilities, warnings: DetectionWarning[] } {
  const ordered = [...uses].sort(byPlace)
  const rows: PermissionRow[] = []
  const warnings: DetectionWarning[] = []
  let capabilities: Tree = {}
  for (const rule of PERMISSION_RULES) {
    const values = new Map<string | null, PermissionRow>()
    for (const use of ordered.filter((one) => matches(rule, one))) {
      const asked = rule.ask(use)
      if ('warning' in asked) warnings.push({ kind: asked.warning, text: asked.text, file: use.file, line: use.line })
      else if (!values.has(asked.value)) values.set(asked.value, { permission: rule.permission, value: asked.value, reads: rule.reads, file: use.file, line: use.line })
    }
    if (values.size === 0) continue
    rows.push(...values.values())
    capabilities = merged(capabilities, rule.declare([...values.keys()]) as Tree)
  }
  return { rows: rows.sort(byPlace), capabilities: capabilities as Capabilities, warnings: warnings.sort(byPlace) }
}
