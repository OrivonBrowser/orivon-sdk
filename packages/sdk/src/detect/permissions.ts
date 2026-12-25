// The permissions a site's uses need: one rule for each row of the permission table of the Web3sites page, in its order,
// and the reading of the uses through them. A permission is a row for each distinct value, at the first use that asks for
// it (the project's own before a package's), and the capabilities that declare the values; a use whose value the code does
// not write is a warning with its line, once for each package where a package builds the address, unless orivon.json
// already declares that capability, which is then the developer's own answer.
import type { Capabilities } from 'orivon-contracts'
import * as words from '../words.ts'
import type { UseNotes } from './args.ts'
import { isUnwritten, merged } from './rule.ts'
import type { Asked, NotesOf, PermissionRule } from './rule.ts'
import { NET_RULES } from './rules-net.ts'
import { PAGE_RULES } from './rules-page.ts'
import type { ForkPlace } from './crawl.ts'
import type { DetectionWarning, PermissionRow, Use } from './types.ts'

export type { Detected, PermissionRule } from './rule.ts'

/** One rule for each row of the page's table, in the table's order: the network's rows come first. */
export const PERMISSION_RULES: readonly PermissionRule[] = [...NET_RULES, ...PAGE_RULES]

/** What each permission lets the site do, as its row of the block reads, by the path the row prints: detection's and the ones only orivon.json writes. */
export const READS: Readonly<Record<string, string>> = {
  'net.https.connect': words.READS_HTTPS_CONNECT,
  'net.tcp.connect': words.READS_TCP_CONNECT,
  'net.tcp.listen.local': words.READS_TCP_LISTEN_LOCAL,
  'net.tcp.listen.network': words.READS_TCP_LISTEN_NETWORK,
  'net.udp.bind.local': words.READS_UDP_BIND_LOCAL,
  'net.udp.bind.network': words.READS_UDP_BIND_NETWORK,
  'net.udp.send': words.READS_UDP_SEND,
  'net.udp.discovery': words.READS_UDP_DISCOVERY,
  'resources.openFiles': words.READS_OPEN_FILES,
  'resources.programs': words.READS_PROGRAMS,
  'resources.threads': words.READS_THREADS,
  'resources.sharedMemoryBytes': words.READS_SHARED_MEMORY,
  fs: words.READS_FS,
  'fs.quotaBytes': words.READS_FS_QUOTA,
  secrets: words.READS_SECRETS,
  fetch: words.READS_FETCH,
  'web.embed': words.READS_WEB_EMBED,
  'media.camera': words.READS_CAMERA,
  'media.microphone': words.READS_MICROPHONE,
  'media.screen': words.READS_SCREEN,
  'integrations.list': words.READS_INTEGRATIONS_LIST,
  'devices.hid': words.READS_DEVICES_HID,
  protocols: words.READS_PROTOCOLS
}

/** By file, then line, then column: the order rows and warnings are printed in. */
export function byPlace (a: { file: string, line: number, column?: number }, b: { file: string, line: number, column?: number }): number {
  if (a.file !== b.file) return a.file < b.file ? -1 : 1
  return a.line - b.line || (a.column ?? 0) - (b.column ?? 0)
}

/**
 * The project's own uses before the packages', then the page's before a forked script's, each by place: the order uses are read in, so
 * a row names the project's own line where there is one, and the page's where the page asks for it as well as a script it forks.
 */
const ownFirstOf = (forks: ReadonlyMap<string, ForkPlace>) => (a: Use, b: Use): number =>
  Number(!a.own) - Number(!b.own) || Number(forks.has(a.file)) - Number(forks.has(b.file)) || byPlace(a, b)

/** What makes a warning the same as one already given: its place, or for an address a package builds, the package. */
const warningKey = (use: Use, kind: DetectionWarning['kind'], text: string): string =>
  kind === 'built-address' && !use.own ? `${kind}\0package\0${use.package ?? ''}\0${text}` : `${kind}\0${use.file}\0${String(use.line)}\0${text}`

/** Whether `capabilities` writes anything at the dotted `path`. */
function declares (capabilities: unknown, path: string): boolean {
  let at = capabilities
  for (const key of path.split('.')) {
    if (typeof at !== 'object' || at === null || Array.isArray(at)) return false
    at = (at as Record<string, unknown>)[key]
  }
  return at !== undefined
}

export interface PermissionsOptions {
  /** The notes the scanner kept of the arguments of a use that do not fold. */
  notes?: ReadonlyMap<Use, UseNotes>
  /** The capabilities orivon.json declares: a warning about one of them is left out. */
  declared?: unknown
  /** The files only a forked script reaches, by the fork that starts each: a row first asked for in one says so. */
  forks?: ReadonlyMap<string, ForkPlace>
}

/** The permission rows, the capabilities that declare them and the warnings, from `uses`: a row for each distinct value, where it is first used. */
export function permissionsOf (uses: readonly Use[], options: PermissionsOptions = {}): { rows: PermissionRow[], capabilities: Capabilities, warnings: DetectionWarning[] } {
  const forks = options.forks ?? new Map<string, ForkPlace>()
  const ownFirst = ownFirstOf(forks)
  const ordered = [...uses].sort(ownFirst)
  const notes: NotesOf = (use) => options.notes?.get(use)
  const rows: PermissionRow[] = []
  const warnings: DetectionWarning[] = []
  const seen = new Set<string>()
  let capabilities: Record<string, unknown> = {}
  for (const rule of PERMISSION_RULES) {
    const asked = new Map<string, Asked>()
    for (const { use, answer } of rule.read(ordered, notes).sort((a, b) => ownFirst(a.use, b.use))) {
      if (isUnwritten(answer)) {
        const key = warningKey(use, answer.kind, answer.text)
        if (!declares(options.declared, answer.path) && !seen.has(key)) warnings.push({ kind: answer.kind, text: answer.text, file: use.file, line: use.line })
        seen.add(key)
        continue
      }
      const key = `${answer.permission}\0${answer.value ?? ''}`
      if (asked.has(key)) continue
      asked.set(key, answer)
      const reads = READS[answer.permission] ?? answer.permission
      const fork = forks.get(use.file)
      rows.push({ permission: answer.permission, value: answer.value, reads: fork === undefined ? reads : words.readsForked(reads, fork.file, fork.line), file: use.file, line: use.line })
    }
    if (asked.size > 0) capabilities = merged(capabilities, rule.declare([...asked.values()]) as Record<string, unknown>)
  }
  return { rows: rows.sort(byPlace), capabilities: capabilities as Capabilities, warnings: warnings.sort(byPlace) }
}
