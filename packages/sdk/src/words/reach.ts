// `check`: what on a built site works in some places only, said once and plainly: addresses written from the root, an entry page whose
// own files are relative, pages in folders, files only another host reads, source maps, the size of a large site, servers the manifest does not declare, and a
// page that loads a file the site folder does not hold.
import { MULTI_PAGE } from './init.ts'
import { atLine, counted, shown } from './shared.ts'

const mebibytes = (bytes: number): string => `${String(bytes / 1024 / 1024)} MiB`
const these = (count: number): string => (count === 1 ? 'it' : 'them')

/** What a site whose addresses begin at "/" is: served at the root of an address, as Orivon, a name and a subdomain gateway serve one, and not under a path. */
const FROM_ROOT = 'the site opens at the root of an address, as it does in Orivon, under a name and at a subdomain gateway, and not under a path such as a gateway\'s /ipfs/<cid>/ (section Opening under a path of docs/site-frameworks.md of the SDK says what opening it there takes)'
const fromRoot = (first: string, line: number): string => `this site writes its addresses from the root, the first, ${first}, on line ${String(line)}: ${FROM_ROOT}`

/** The one hint for a site whose addresses begin with "/": `address` is the first of them, written on `line` of the file the hint names. */
export const reachFromRoot = (address: string, line: number): string => fromRoot(shown(address), line)
/** The same hint when the first thing is a `<base href>` that starts at the root, which makes every address of its page begin there. */
export const reachFromRootBase = (href: string, line: number): string => fromRoot(`<base href=${shown(href)}>`, line)
/** The other side: the entry page names its own scripts or style sheets relatively, which an address of more than one part answered with the entry cannot find. */
export const reachEntryRelative = (address: string, line: number): string =>
  `the entry page loads its own scripts or style sheets by relative addresses, the first, ${shown(address)}, on line ${String(line)}: an address of more than one part with no file of its own, such as /inbox/42, is answered with this page, which then asks for those files below that address (/inbox/assets/app.js) and gets none, so they do not load there; written from the root (/assets/app.js) they load at every depth (section Addresses of scripts and style sheets of docs/site-routing.md of the SDK)`
/**
 * The entry page loads no script or style sheet of its own through a tag or an `@import` (one a browser runs or applies, and the site's), so the addresses `build` wrote
 * into it are relative; what an inline script imports decides nothing. `depth` is how many folders the entry stands below the root: those addresses climb that
 * many `../`, so they hold at an address of `depth + 1` parts or fewer and are lost at one with more, which Orivon answers with the entry. The example is the
 * shortest such address, and the file it asks for is the same at every depth.
 */
export const reachEntryNothingTellsAt = (depth: number): string => {
  const parts = depth + 1
  return `the entry page loads no script or style sheet of its own through a tag or an @import, so the addresses build wrote into it (the two script tags that name orivon-gate/, the link to the manifest, the files its inline scripts moved into) are relative: an address of more than ${parts === 1 ? 'one part' : `${String(parts)} parts`} with no file of its own, such as /inbox/${'a/'.repeat(depth)}42, is answered with this page, which then asks for those files below that address (/inbox/orivon-gate/core.js) and gets none, so they do not load there; <base href="/"> as the first thing in <head> says the site stands at the root of its address, and build then writes them from the root (section Addresses of scripts and style sheets of docs/site-routing.md of the SDK)`
}
/** The same hint for an entry at the root of the site, where the example is `/inbox/42`. */
export const reachEntryNothingTells = reachEntryNothingTellsAt(0)

/** The pages that stand in folders: how many, the first few, and what Orivon does with their addresses. */
export const reachPages = (count: number, examples: readonly string[]): string => {
  const more = count - examples.length
  return `${count === 1 ? '1 page stands in a folder' : `${String(count)} pages stand in folders`} (${examples.join(', ')}${more > 0 ? `, and ${String(more)} more` : ''}): ${MULTI_PAGE}`
}

export const reachOtherHost = (names: readonly string[]): string =>
  `${names.join(', ')} ${names.length === 1 ? 'is' : 'are'} written for another host: nothing in Orivon or on IPFS reads ${these(names.length)}, so a redirect, a header or a rewrite written there does not happen`
/** `_redirects` is read by a gateway that serves the site at a subdomain or a name, as the specification of the file says, and never under a path; Orivon answers an address with no file itself. */
export const reachRedirects = '_redirects is not read by Orivon, which answers an address with no file by itself; the specification of the file says a gateway that serves the site at a subdomain or a name reads it and one that serves it under a path does not, so a rule there, such as /* /index.html 200, decides what a visitor in another browser gets for an address with no file (section Deep links in another browser of docs/site-publishing.md of the SDK)'
export const reachTwins = (count: number, first: string): string =>
  `${count === 1 ? '1 file is' : `${String(count)} files are`} a .gz or .br copy of a file beside ${these(count)} (the first, ${first}): nothing serves ${these(count)}, and ${count === 1 ? 'it counts' : 'they count'} toward the bundle's size`
export const reachSourceMaps = (mapBytes: number, totalBytes: number, maxAsset: number): string =>
  `source maps (.map files) are ${String(mapBytes)} of the ${counted(totalBytes, 'byte')} of this bundle, more than a quarter: every visitor who installs the site downloads them, and one file may hold ${mebibytes(maxAsset)} at most`
export const reachLargeSite = (totalBytes: number, older: number): string =>
  `this site holds ${mebibytes(Math.ceil(totalBytes / 1024 / 1024) * 1024 * 1024)}: Orivon 0.2.1 and later install a site of any size the visitor's disk has room for, and an Orivon before 0.2.1 refuses one over ${mebibytes(older)}`

/** The three things Orivon serves from the site's own files only, whatever the manifest declares. */
export type OwnFilesUse = 'script' | 'style sheet' | 'frame'

export const reachNeverFromServer = (server: string, line: number, use: OwnFilesUse): string =>
  `line ${String(line)}: a ${use} loads from the server ${server}, and Orivon serves an installed site's scripts, style sheets and frames from its own files only, whatever capabilities.net declares: it will not load, so put the file in the site folder`
export const reachUndeclaredServer = (server: string, line: number): string =>
  `line ${String(line)}: loads from the server ${server}, which capabilities.net.https.connect of the manifest does not declare: Orivon refuses a request to a server the manifest does not declare, so it does not load; add ${shown(server)} to it`
export const reachMoreServers = (count: number): string =>
  `${count === 1 ? '1 more server is' : `${String(count)} more servers are`} named in the pages and style sheets of this site, and the same rules hold for ${these(count)}`
export const reachScriptHosts = (hosts: readonly string[], more: number): string =>
  `scripts of this site hold addresses at the start of a string (${hosts.join(', ')}${more > 0 ? `, and ${String(more)} more` : ''}) and the manifest declares no net: Orivon refuses a fetch to a server the manifest does not declare, so declare each server the site fetches from in capabilities.net.https.connect; a host the site never fetches from needs nothing`
export const reachVisitorNoAddress = 'gate has no address, so a visitor on an ordinary domain is offered the download and a copy of the address, never Open in Orivon: write one in orivon.json, as "gate": { "address": "mysite.eth" }, with the .eth name or the ipfs:// or ipns:// address the site is published at (a visitor on a gateway or an .eth gateway needs none)'

/** `file` is a file of the visitor page that no tag of a page loads, so the rule for a file a page loads and the site lacks does not say it. */
export const reachVisitorFileMissing = (file: string): string =>
  `loads the visitor page, whose seven files are copied together from the gate/ folder of orivon-site, and ${file} is not in the site folder: copy it again from there`

/** What a page loads from a file the site folder does not hold, which the sentence says by what it is. */
export type MissingUse = Exclude<OwnFilesUse, 'frame'>
const MISSING_COST: Readonly<Record<MissingUse, string>> = {
  script: 'the script will not load and nothing it does will happen',
  'style sheet': 'the style sheet will not load and the page will show without its styles'
}

/** `path` is where the address leads in the site folder, or undefined when it leads above the root of the site. */
export const reachMissingFile = (line: number, address: string, path: string | undefined, use: MissingUse): string =>
  `${atLine(line)}: this page loads ${shown(address)}, which is ${path === undefined ? 'outside the site, and no file of the site is there' : `${shown(path)} in the site folder, and no such file is there`}: an installed site answers only the files it holds, so ${MISSING_COST[use]}; a relative address is read from the folder of its page, or from the one its <base href> names`
export const reachMissingMorePages = (count: number): string =>
  `and ${counted(count, 'more page')} ${count === 1 ? 'loads a file' : 'load files'} the site folder does not hold`
