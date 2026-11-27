// `check`: what on a built site works in some places only, said once and plainly: an address that leaves the folder, pages in
// folders, files only another host reads, source maps, servers the manifest does not declare, and a page that loads a file the site
// folder does not hold.
import { MULTI_PAGE } from './init.ts'
import { atLine, counted, shown } from './shared.ts'

const mebibytes = (bytes: number): string => `${String(bytes / 1024 / 1024)} MiB`
const these = (count: number): string => (count === 1 ? 'it' : 'them')

/** What an address that begins with "/" does, which the two findings about it end with. */
const ROOT_ONLY = 'an address that begins with "/" works where the site is the root of its address, as it is under a name when Orivon opens an installed site, and answers nothing under a path such as a gateway\'s /ipfs/<cid>/'

export const reachRootAddresses = (count: number, first: string, line: number): string =>
  `${count === 1 ? '1 address begins' : `${String(count)} addresses begin`} with "/", the first, ${shown(first)}, on line ${String(line)}: ${ROOT_ONLY}`
/** The same addresses in several files, said once for the files that hold them: the first three files and how many there are. */
export const reachRootShared = (count: number, first: string, examples: readonly string[], files: number): string => {
  const more = files - examples.length
  return `${count === 1 ? '1 address begins' : `${String(count)} addresses begin`} with "/", the first, ${shown(first)}, in each of ${String(files)} files (${examples.join(', ')}${more > 0 ? `, and ${String(more)} more` : ''}): ${ROOT_ONLY}`
}
export const reachRootBase = (line: number, href: string): string => `line ${String(line)}: <base href=${shown(href)}> makes every address of this page begin at "/": ${ROOT_ONLY}`

/** The pages that stand in folders: how many, the first few, and what Orivon does with their addresses. */
export const reachPages = (count: number, examples: readonly string[]): string => {
  const more = count - examples.length
  return `${count === 1 ? '1 page stands in a folder' : `${String(count)} pages stand in folders`} (${examples.join(', ')}${more > 0 ? `, and ${String(more)} more` : ''}): ${MULTI_PAGE}`
}

export const reachOtherHost = (names: readonly string[]): string =>
  `${names.join(', ')} ${names.length === 1 ? 'is' : 'are'} written for another host: nothing in Orivon or on IPFS reads ${these(names.length)}, so a redirect, a header or a rewrite written there does not happen`
export const reachTwins = (count: number, first: string): string =>
  `${count === 1 ? '1 file is' : `${String(count)} files are`} a .gz or .br copy of a file beside ${these(count)} (the first, ${first}): nothing serves ${these(count)}, and ${count === 1 ? 'it counts' : 'they count'} toward the bundle's size`
export const reachSourceMaps = (mapBytes: number, totalBytes: number, maxAsset: number, maxBundle: number): string =>
  `source maps (.map files) are ${String(mapBytes)} of the ${counted(totalBytes, 'byte')} of this bundle, more than a quarter, and count toward the caps on its size: ${mebibytes(maxAsset)} for one file and ${mebibytes(maxBundle)} for the bundle`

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
export const reachVisitorNoAddress = 'gate has no address, so a visitor on an ordinary domain is offered the download and a copy of the address, never Open in Orivon: write one in orivon-sdk.json, as "gate": { "address": "mysite.eth" }, with the .eth name or the ipfs:// or ipns:// address the site is published at (a visitor on a gateway or an .eth gateway needs none)'

/** `file` is a file of the visitor page that no tag of a page loads, so the rule for a file a page loads and the site lacks does not say it. */
export const reachVisitorFileMissing = (file: string): string =>
  `loads the visitor page, whose five files are copied together from the gate/ folder of @orivon/site, and ${file} is not in the site folder: copy it again from there`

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
