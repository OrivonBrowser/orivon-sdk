// How a use meets the support table: the row that speaks for it, and the name the report prints it under, which is
// `<module>.<member>` as the table writes them. `fs` and `node:fs` are one module, so a use of `sqlite` finds `node:sqlite`.
// Electron's exports with a module of their own are `electron.<export>`; the rest are members of `electron`, and what
// `@electron/remote` adds to them is its `remote` row. `@electron/remote/main` is a module of the Electron half of its own.
import { REMOTE_MAIN } from '../detect/scan.ts'
import type { Use } from '../detect/types.ts'
import * as words from '../words.ts'
import type { SupportFix, SupportLevel, SupportRow, SupportTable } from './support-table.ts'

/** What the report says of a use: a level, or `unknown` for a member the table has no row for; the name; the note before `{0}` is filled. */
export interface Verdict {
  level: Exclude<SupportLevel, 'full'> | 'unknown'
  name: string
  note: string
  /** What is lost, where the row is a limitation and says it. */
  limit?: string
  fix?: SupportFix
  /** The call throws or rejects where Node or Electron would work. */
  fails?: boolean
  /** The call does nothing and says nothing. */
  silent?: boolean
}

interface Module { name: string, rows: ReadonlyMap<string, SupportRow> }

export interface TableIndex {
  /** Node's modules by their name without `node:`. */
  node: ReadonlyMap<string, Module>
  /** Electron's modules by their name: `electron`, `electron.app`. */
  electron: ReadonlyMap<string, Module>
  /** Each built-in a tab does not have, by its name without `node:`, to the name the table writes. */
  missingNode: ReadonlyMap<string, string>
  /** Each export of `electron` a tab does not have. */
  missingElectron: ReadonlySet<string>
  versions: { node: string, electron: string }
}

const bare = (name: string): string => (name.startsWith('node:') ? name.slice('node:'.length) : name)

/**
 * The methods every object and every function has (`hasOwnProperty`, `toString`, `call`, `bind`). Read off a module (`buffer.hasOwnProperty`,
 * `stream.call`) one is the language's, no member of the module a table could have a row for. Data properties such as `name` are not here:
 * a module may have one.
 */
const PROTOTYPE_METHODS: ReadonlySet<string> = new Set([Object.prototype, Function.prototype]
  .flatMap((prototype) => Object.getOwnPropertyNames(prototype).filter((name) => typeof Object.getOwnPropertyDescriptor(prototype, name)?.value === 'function')))

/** `name` as a member the table has no row for, or nothing where the name ends in a method every object has. */
function unknownRow (name: string, runtime: 'Node' | 'Electron', version: string): Verdict | undefined {
  return PROTOTYPE_METHODS.has(name.slice(name.lastIndexOf('.') + 1)) ? undefined : { level: 'unknown', name, note: words.supportNoRow(runtime, version) }
}

/** `table` arranged for a lookup by module and member. */
export function indexOf (table: SupportTable): TableIndex {
  const node = new Map<string, Module>()
  const electron = new Map<string, Module>()
  for (const module of table.modules) {
    const rows = new Map(module.rows.flatMap((row) => row.members.map((member) => [member, row] as const)))
    if (module.runtime === 'node') node.set(bare(module.name), { name: module.name, rows })
    else electron.set(module.name, { name: module.name, rows })
  }
  return {
    node,
    electron,
    missingNode: new Map(table.missing.node.map((name) => [bare(name), name])),
    missingElectron: new Set(table.missing.electron.map((name) => name.replace(/^electron\./, ''))),
    versions: { node: table.node, electron: table.electron }
  }
}

/** What `@electron/remote` adds to the exports of `electron`, which here is the remote module itself: `electron`'s `remote` row speaks for them. */
const REMOTE_MEMBERS: ReadonlySet<string> = new Set(['getCurrentWindow', 'getCurrentWebContents', 'getGlobal'])

/** A row's verdict under `name`: none for a row that works in full. */
function ofRow (row: SupportRow, name: string): Verdict | undefined {
  if (row.level === 'full') return undefined
  return {
    level: row.level,
    name,
    note: row.report,
    ...(row.limit === undefined ? {} : { limit: row.limit }),
    ...(row.fix === undefined ? {} : { fix: row.fix }),
    ...(row.behaviour === 'throws' || row.behaviour === 'rejects' ? { fails: true } : {}),
    ...(row.behaviour === 'inert' ? { silent: true } : {})
  }
}

/**
 * A use of a Node module. A whole-module read (an import, `default`) says nothing of a member, and a method of an object a call
 * made (`Server.listen`) is reported where the call made it, so neither has a line. The import of a built-in a tab does not have
 * has one, and a member the table has no row for is not one of the Node the table follows.
 */
function nodeVerdict (index: TableIndex, use: Use): Verdict | undefined {
  const module = index.node.get(bare(use.module))
  if (module === undefined) {
    const missing = index.missingNode.get(bare(use.module))
    return missing !== undefined && use.member === null ? { level: 'unsupported', name: missing, note: words.SUPPORT_NO_MODULE } : undefined
  }
  if (use.member === null || use.member === 'default' || use.member.includes('.')) return undefined
  const row = module.rows.get(use.member)
  const name = `${module.name}.${use.member}`
  return row === undefined ? unknownRow(name, 'Node', index.versions.node) : ofRow(row, name)
}

/** The members of an export's module that may speak for the path after the export: the whole path, then each shorter tail (a member reached through an object, `defaultSession.setProxy`), then each shorter head (`commandLine.appendSwitch`). */
function candidates (path: readonly string[]): string[] {
  const tails = path.map((_part, from) => path.slice(from).join('.'))
  const heads = path.slice(1).map((_part, cut) => path.slice(0, path.length - 1 - cut).join('.'))
  return [...tails, ...heads]
}

/**
 * A use of `electron`, while the table holds Electron's modules (until then none is reported). The export itself, read or made
 * with `new`, is its row of `electron` or the `constructor` of its module; a read of an export whose module has neither, such
 * as `app` passed on, has no line.
 */
function electronVerdict (index: TableIndex, member: string | null): Verdict | undefined {
  if (index.electron.size === 0 || member === null) return undefined
  const [head = '', ...path] = member.split('.')
  if (index.missingElectron.has(head)) return { level: 'unsupported', name: `electron.${head}`, note: words.SUPPORT_NO_EXPORT }
  const own = index.electron.get(`electron.${head}`)
  const whole = index.electron.get('electron')?.rows.get(head)
  if (own === undefined) {
    if (whole !== undefined) return ofRow(whole, `electron.${head}`)
    const remote = REMOTE_MEMBERS.has(head) ? index.electron.get('electron')?.rows.get('remote') : undefined
    return remote === undefined ? unknownRow(`electron.${head}`, 'Electron', index.versions.electron) : ofRow(remote, 'electron.remote')
  }
  if (path.length === 0) {
    const row = whole ?? own.rows.get('constructor')
    return row === undefined ? undefined : ofRow(row, `electron.${head}`)
  }
  for (const name of candidates(path)) {
    const row = own.rows.get(name)
    if (row !== undefined) return ofRow(row, `${own.name}.${name}`)
  }
  return unknownRow(`electron.${member}`, 'Electron', index.versions.electron)
}

/** A use of `@electron/remote/main`, while the table holds Electron's modules: its member's row, and a member with none is unknown. */
function remoteMainVerdict (index: TableIndex, member: string | null): Verdict | undefined {
  if (index.electron.size === 0 || member === null) return undefined
  const row = index.electron.get(REMOTE_MAIN)?.rows.get(member)
  const name = `${REMOTE_MAIN}.${member}`
  return row === undefined ? unknownRow(name, 'Electron', index.versions.electron) : ofRow(row, name)
}

/** What the report says of `use`, or nothing: a use of a module the table does not list (the page's own APIs, a package) has no line. */
export function verdictOf (index: TableIndex, use: Use): Verdict | undefined {
  if (use.module === 'electron') return electronVerdict(index, use.member)
  return use.module === REMOTE_MAIN ? remoteMainVerdict(index, use.member) : nodeVerdict(index, use)
}
