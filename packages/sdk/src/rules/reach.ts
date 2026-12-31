// What a built site does in some places only, and that no error shows: addresses written from the root, an entry page whose own files are
// relative, pages that stand in folders, files only another host reads, source maps that fill the bundle, a size an older Orivon refuses, and servers the site reaches that
// its manifest does not declare. None of it is refused when the site is installed, so each is a warning or a hint, and "what `check`
// refuses, the browser refuses" holds. The rules read the site folder, whatever the manifest declares, and are quiet on a folder that has none of it.
import { beginsAtRoot } from '../bundle/page-head.ts'
import { isVisitorFile } from '../bundle/visitor.ts'
import { isBundled } from '../bundle/walk.ts'
import { reservedPortsOf } from '../compat.ts'
import { hint, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { ProjectSettings } from '../project.ts'
import { DDOC_PATH, MANIFEST_PATH, fileName } from '../site.ts'
import { MAX_ASSET_BYTES } from '../synced/bundle-hash.ts'
import * as words from '../words.ts'
import type { Context } from './context.ts'
import { declaredServers, declares, declaresNet, scriptServers, serverOf } from './reach-net.ts'
import type { Server } from './reach-net.ts'
import { refusesOtherHostScripts } from './pages.ts'
import { pageReferences, sheetReferences } from './reach-refs.ts'
import type { PageReading, Reference, Use } from './reach-refs.ts'
import { missingFileFindings } from './reach-missing.ts'

const ENTRY_PAGE = 'index.html'
/** The most the files of a site held in an Orivon before 0.2.1. */
const OLDER_SITE_BYTES = 512 * 1024 * 1024
const PAGE = /\.html?$/i
const STYLE_SHEET = /\.css$/i
const SCRIPT = /\.(?:m?js|cjs)$/i
/** The file a gateway that serves the site at a subdomain or a name reads, and Orivon does not: a rule there answers an address with no file. It has a hint of its own. */
const REDIRECTS = '_redirects'
/** What another host reads at the root of a site: a header, a domain, a build setting, a redirect that a host of its own reads. In the order a hint lists them. */
const OTHER_HOST_FILES = ['_headers', 'netlify.toml', 'vercel.json', '.htaccess', 'firebase.json', 'staticwebapp.config.json', '_routes.json', 'CNAME', '.nojekyll']
const MAX_EXAMPLES = 3
const MAX_SERVERS = 5
const MAX_SCRIPT_SERVERS = 5

/** The entry page: the file the manifest's `entry` names, as the folder holds it, and `index.html` where it names none. */
function entryOf (manifest: Context['manifest']): string {
  const entry = manifest['entry']
  return typeof entry === 'string' ? fileName(entry) ?? entry : ENTRY_PAGE
}

/** How many folders below the root the file at `path` stands: `a/b/page.html` is two. */
const depthOf = (path: string): number => path.split('/').length - 1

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
 * The one hint for the addresses written from the root: the first one, in the first file that has one, or the root `<base>` of its page. A page's own
 * links (`<a href="/about">`, a form's action) are not counted: for a history router they are the routes, and nothing loads from them.
 */
function rootFinding (readings: readonly FileReading[]): Finding[] {
  for (const { file, reading } of readings) {
    if (reading.base !== undefined) return [hint(file, words.reachFromRootBase(reading.base.href, reading.base.line))]
    const first = reading.references.find((reference) => reference.use !== 'link' && beginsAtRoot(reference.address))
    if (first !== undefined) return [hint(file, words.reachFromRoot(first.address, first.line))]
  }
  return []
}

/**
 * In a project with a `build`: the hints for the entry page the manifest names (`index.html` where it names none), which Orivon answers for an address with
 * no file. One when a file of its own that decides the form of `build`'s addresses (`decidingFiles`) is written relative where no `<base>` that leaves the
 * page reaches it, since an address of more than one part then asks for it below itself. Else one when no file of its own decides and an address `build`
 * wrote into the page is relative where no such `<base>` reaches it: the same loss, for the SDK's files. What `build` wrote (`pageReferences` leaves it out)
 * is the SDK's, not the page's own.
 */
function entryFinding (readings: readonly FileReading[], built: boolean, entry: string): Finding[] {
  const reading = built ? readings.find(({ file }) => file === entry)?.reading : undefined
  if (reading === undefined) return []
  const deciding = reading.deciding ?? []
  const lost = deciding.find(({ kind, reached }) => kind === 'relative' && !reached)
  if (lost !== undefined) return [hint(entry, words.reachEntryRelative(lost.address, lost.line))]
  return reading.builtRelative === true && deciding.length === 0 ? [hint(entry, words.reachEntryNothingTellsAt(depthOf(entry)))] : []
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
function serverFindings (servers: ReadonlyMap<string, ServerUse>, declared: readonly unknown[], reserved: readonly number[]): Finding[] {
  const found: Finding[] = []
  for (const { server, own, shown } of servers.values()) {
    if (own !== undefined) found.push(warning(own.file, words.reachNeverFromServer(server.name, own.line, own.use)))
    else if (shown !== undefined && !declares(declared, server, reserved)) found.push(warning(shown.file, words.reachUndeclaredServer(server.name, shown.line)))
  }
  return found.length > MAX_SERVERS ? [...found.slice(0, MAX_SERVERS), warning(MANIFEST_PATH, words.reachMoreServers(found.length - MAX_SERVERS))] : found
}

/** The pages below the root (not the entry page, which Orivon answers at the root), the files another host reads, the compressed twins, the source maps and the size of it all: what the names and sizes of the files say. */
function folderFindings (all: readonly string[], files: readonly string[], sizes: { total: number, maps: number }, entry: string): Finding[] {
  const found: Finding[] = []
  const pages = files.filter((file) => file.endsWith('/index.html') && file !== entry)
  if (pages[0] !== undefined) found.push(warning(pages[0], words.reachPages(pages.length, pages.slice(0, MAX_EXAMPLES))))
  const named = new Set(all)
  if (named.has(REDIRECTS)) found.push(hint(REDIRECTS, words.reachRedirects))
  const others = OTHER_HOST_FILES.filter((name) => named.has(name))
  if (others[0] !== undefined) found.push(hint(others[0], words.reachOtherHost(others)))
  const present = new Set(files)
  // The page of a program written for Linux asks for its copy by name, where the server compresses nothing.
  const twins = files.filter((file) => /\.(?:gz|br)$/.test(file) && !file.startsWith('orivon-linux/') && present.has(file.slice(0, -3)))
  if (twins[0] !== undefined) found.push(hint(twins[0], words.reachTwins(twins.length, twins[0])))
  if (sizes.maps * 4 > sizes.total) found.push(hint(MANIFEST_PATH, words.reachSourceMaps(sizes.maps, sizes.total, MAX_ASSET_BYTES)))
  if (sizes.total > OLDER_SITE_BYTES) found.push(hint(MANIFEST_PATH, words.reachLargeSite(sizes.total, OLDER_SITE_BYTES)))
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
    const reading = PAGE.test(file) ? pageReferences(decoder.decode(bytes), { path: file }) : STYLE_SHEET.test(file) ? { references: sheetReferences(decoder.decode(bytes)), base: undefined } : undefined
    if (reading !== undefined) {
      readings.push({ file, reading })
      noteServers(servers, file, reading.references, sayScripts)
    } else if (looksAtScripts && SCRIPT.test(file)) {
      for (const name of scriptServers(decoder.decode(bytes))) if (!scriptNames.has(name)) scriptNames.set(name, file)
    }
  }
  const entry = entryOf(manifest)
  const found = [...rootFinding(readings), ...entryFinding(readings, ctx.built ?? ctx.config.build !== undefined, entry)]
  found.push(...folderFindings(all, files, sizes, entry), ...serverFindings(servers, declaredServers(manifest), reservedPortsOf(ctx.target)))
  const names = [...scriptNames.keys()]
  const firstFile = scriptNames.get(names[0] ?? '')
  if (firstFile !== undefined) found.push(hint(firstFile, words.reachScriptHosts(names.slice(0, MAX_SCRIPT_SERVERS), Math.max(0, names.length - MAX_SCRIPT_SERVERS))))
  found.push(...missingFileFindings(site, files))
  return found
}
