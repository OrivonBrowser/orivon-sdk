// What a built site does in some places only, and that no error shows: an address that begins with `/`, pages that stand in folders, files only
// another host reads, source maps that fill the bundle, and servers the site reaches that its manifest does not declare. None of it is refused
// when the site is installed, so each is a warning or a hint, and "what `check` refuses, the browser refuses" holds. The rules read the
// site folder, whatever the manifest declares, and are quiet on a folder that has none of it.
import { isVisitorFile } from '../bundle/visitor.ts'
import { isBundled } from '../bundle/walk.ts'
import { hint, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { DDOC_PATH, MANIFEST_PATH } from '../site.ts'
import { MAX_ASSET_BYTES, MAX_BUNDLE_BYTES } from '../synced/bundle-hash.ts'
import * as words from '../words.ts'
import type { Context } from './context.ts'
import { declaredServers, declares, declaresNet, scriptServers, serverOf } from './reach-net.ts'
import type { Server } from './reach-net.ts'
import { refusesOtherHostScripts } from './pages.ts'
import { isRootAddress, pageReferences, sheetReferences } from './reach-refs.ts'
import type { PageReading, Reference, Use } from './reach-refs.ts'
import { missingFileFindings } from './reach-missing.ts'

const PAGE = /\.html?$/i
const STYLE_SHEET = /\.css$/i
const SCRIPT = /\.(?:m?js|cjs)$/i
/** What another host reads at the root of a site: a redirect, a header, a domain, a build setting. In the order a hint lists them. */
const OTHER_HOST_FILES = ['_redirects', '_headers', 'netlify.toml', 'vercel.json', '.htaccess', 'firebase.json', 'staticwebapp.config.json', '_routes.json', 'CNAME', '.nojekyll']
const MAX_EXAMPLES = 3
const MAX_SERVERS = 5
const MAX_SCRIPT_SERVERS = 5

/** Where a server is first named, as something Orivon serves from the site's own files only, and as something the page shows. */
interface ServerUse {
  server: Server
  own?: { file: string, line: number, use: Exclude<Use, 'link' | 'asset'> }
  shown?: { file: string, line: number }
}

interface FileReading {
  file: string
  reading: PageReading
}

/**
 * The warnings about addresses that begin with `/`. An address that two files or more write is said once, for those files, and addresses the
 * same files hold share one sentence; then each file says the rest: its root `<base>` if it has one, else the addresses it holds alone.
 */
function rootFindings (readings: readonly FileReading[]): Finding[] {
  const held = new Map<string, string[]>()
  for (const { file, reading } of readings) {
    if (reading.base !== undefined) continue
    for (const { address } of reading.references) {
      if (!isRootAddress(address)) continue
      const files = held.get(address) ?? []
      if (files.at(-1) !== file) files.push(file)
      held.set(address, files)
    }
  }
  const groups = new Map<string, { files: string[], addresses: string[] }>()
  for (const [address, files] of held) {
    if (files.length < 2) continue
    const group = groups.get(files.join('\n')) ?? { files, addresses: [] }
    group.addresses.push(address)
    groups.set(files.join('\n'), group)
  }
  const shared = new Set([...groups.values()].flatMap((group) => group.addresses))
  const found = [...groups.values()].map(({ files, addresses }) => warning(files[0] ?? '', words.reachRootShared(addresses.length, addresses[0] ?? '', files.slice(0, MAX_EXAMPLES), files.length)))
  for (const { file, reading } of readings) {
    if (reading.base !== undefined) {
      found.push(warning(file, words.reachRootBase(reading.base.line, reading.base.href)))
      continue
    }
    const roots = reading.references.filter((reference) => isRootAddress(reference.address) && !shared.has(reference.address))
    const first = roots[0]
    if (first !== undefined) found.push(warning(file, words.reachRootAddresses(roots.length, first.address, first.line)))
  }
  return found
}

/** `sayScripts` is false when the pages rule already says each `<script src>` of another server as a problem, so this one stays quiet about it. */
function noteServers (servers: Map<string, ServerUse>, file: string, references: readonly Reference[], sayScripts: boolean): void {
  for (const { address, line, use, script } of references) {
    const server = serverOf(address)
    if (use === 'link' || server === undefined || (script === true && !sayScripts)) continue
    const named = servers.get(server.name) ?? { server }
    servers.set(server.name, named)
    if (use === 'asset') named.shown ??= { file, line }
    else named.own ??= { file, line, use }
  }
}

/** A warning for each server a script, a style sheet or a frame comes from, and each a page shows that the manifest does not declare; at most `MAX_SERVERS`, then a count. */
function serverFindings (servers: ReadonlyMap<string, ServerUse>, declared: readonly unknown[]): Finding[] {
  const found: Finding[] = []
  for (const { server, own, shown } of servers.values()) {
    if (own !== undefined) found.push(warning(own.file, words.reachNeverFromServer(server.name, own.line, own.use)))
    else if (shown !== undefined && !declares(declared, server)) found.push(warning(shown.file, words.reachUndeclaredServer(server.name, shown.line)))
  }
  return found.length > MAX_SERVERS ? [...found.slice(0, MAX_SERVERS), warning(MANIFEST_PATH, words.reachMoreServers(found.length - MAX_SERVERS))] : found
}

/** The pages below the root, the files another host reads, the compressed twins and the source maps: what the file names alone say. */
function folderFindings (all: readonly string[], files: readonly string[], sizes: { total: number, maps: number }): Finding[] {
  const found: Finding[] = []
  const pages = files.filter((file) => file.endsWith('/index.html'))
  if (pages[0] !== undefined) found.push(warning(pages[0], words.reachPages(pages.length, pages.slice(0, MAX_EXAMPLES))))
  const named = new Set(all)
  const others = OTHER_HOST_FILES.filter((name) => named.has(name))
  if (others[0] !== undefined) found.push(hint(others[0], words.reachOtherHost(others)))
  const present = new Set(files)
  const twins = files.filter((file) => /\.(?:gz|br)$/.test(file) && present.has(file.slice(0, -3)))
  if (twins[0] !== undefined) found.push(hint(twins[0], words.reachTwins(twins.length, twins[0])))
  if (sizes.maps * 4 > sizes.total) found.push(hint(MANIFEST_PATH, words.reachSourceMaps(sizes.maps, sizes.total, MAX_ASSET_BYTES, MAX_BUNDLE_BYTES)))
  return found
}

export function reachRules (ctx: Context): Finding[] {
  const { site, manifest } = ctx
  const all = site.files()
  const files = all.filter(isBundled)
  const decoder = new TextDecoder()
  const servers = new Map<string, ServerUse>()
  const scriptNames = new Map<string, string>()
  const looksAtScripts = !declaresNet(manifest)
  const sayScripts = !refusesOtherHostScripts(ctx.target)
  const sizes = { total: 0, maps: 0 }
  const readings: FileReading[] = []
  for (const file of files) {
    const bytes = site.read(file)
    if (bytes === undefined) continue
    if (file !== DDOC_PATH) sizes.total += bytes.length
    if (file.endsWith('.map')) sizes.maps += bytes.length
    // The visitor page's files are the SDK's, not the project's: its script names the download address, which the page goes to and never fetches from.
    if (isVisitorFile(file)) continue
    const reading = PAGE.test(file) ? pageReferences(decoder.decode(bytes)) : STYLE_SHEET.test(file) ? { references: sheetReferences(decoder.decode(bytes)), base: undefined } : undefined
    if (reading !== undefined) {
      readings.push({ file, reading })
      noteServers(servers, file, reading.references, sayScripts)
    } else if (looksAtScripts && SCRIPT.test(file)) {
      for (const name of scriptServers(decoder.decode(bytes))) if (!scriptNames.has(name)) scriptNames.set(name, file)
    }
  }
  const found = rootFindings(readings)
  found.push(...folderFindings(all, files, sizes), ...serverFindings(servers, declaredServers(manifest)))
  const names = [...scriptNames.keys()]
  const firstFile = scriptNames.get(names[0] ?? '')
  if (firstFile !== undefined) found.push(hint(firstFile, words.reachScriptHosts(names.slice(0, MAX_SCRIPT_SERVERS), Math.max(0, names.length - MAX_SCRIPT_SERVERS))))
  found.push(...missingFileFindings(site, files))
  return found
}
