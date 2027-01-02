// What `check` says of the pages of a site that will not run in Orivon: an inline script, an `on...=` attribute and a script of
// another host, which the policy a registered site's pages are served with refuses, and the link that makes Orivon find the manifest.
// What `fitPage` already says of a page (an inline import map, a `javascript:` address) is said in words/build.ts, once.
// A finding names its page, so each sentence about a place starts with the line.
import { NOT_IN_ORIVON, atLine as at, counted, shown } from './shared.ts'

const FROM_FILES = "a registered site's pages run scripts from the site's own files only"
/** What `orivon-sdk build` did to every page, so a folder it wrote that still holds the thing was changed after it. */
const BUILT = 'orivon-sdk build moves it into a file of the site, so this folder was changed after the build: run orivon-sdk build again'

/** `start` is how the script's text begins, so that the scripts of a page written on one line are told apart. */
export const pageInlineScript = (line: number, start: string, built: boolean): string =>
  `${at(line)}: this inline script, ${shown(start)}, ${NOT_IN_ORIVON}: ${FROM_FILES}, and ${built ? BUILT : 'a script written in the page is not one: move it into a file of the site and load it with <script src>'}`
export const pageHandlerAttribute = (line: number, element: string, attribute: string, built: boolean): string =>
  `${at(line)}: the ${attribute} attribute of <${element}> ${NOT_IN_ORIVON}: ${FROM_FILES}, and ${built ? BUILT : `a handler written in the page is not one: attach it from a file of the site with addEventListener(${shown(attribute.slice(2))}, ...)`}`
export const pageRemoteScript = (line: number, address: string): string =>
  `${at(line)}: this script is loaded from another host, ${shown(address)}, so it ${NOT_IN_ORIVON}: ${FROM_FILES}: save the file in the site and load it from there`
export const pageNoManifestLink = (tag: string): string =>
  `has no ${tag}: Orivon reads a site's manifest only after it sees that link in a page, so when a visitor opens the site at this page it is an ordinary web page and nothing the manifest declares is asked for: add the link to the <head>`
export const pageMore = (count: number): string => `and ${String(count)} more of this kind on this page`
export const pagesNoManifestLinkMore = (count: number): string => `and ${counted(count, 'more page')} with no orivon-manifest link`
/** `tags` are the two script tags for this page, as `build` writes them for a page in its folder. */
export const pageNoVisitor = (tags: string): string =>
  `has no visitor page: a visitor whose browser is not Orivon is shown this page as it is, and a Web3site cannot work there: put ${tags} in its <head>, ahead of its first script or style sheet, the text of orivon-gate/noscript.html first in its <body>, and the seven files of the gate/ folder of orivon-site in the site folder as orivon-gate/ (the site template does all of it); "gate": "off" in orivon.json says you want none`
export const pagesNoVisitorMore = (count: number): string => `and ${counted(count, 'more page')} with no visitor page`
/** `attributes` are those the tag lacks, as `build` writes them; `pictures` the files of them the folder of the visitor page lacks. */
export const pageVisitorInvite = (attributes: string, pictures: readonly string[]): string =>
  `its visitor page shows its own title, description and pictures in place of those gate in orivon.json names: add${attributes} to the tag that loads orivon-gate/gate.js${pictures.length === 0 ? '' : `, and copy ${pictures.join(' and ')} into orivon-gate/ from the paths gate names`}`
export const pagesVisitorInviteMore = (count: number): string => `and ${counted(count, 'more page')} whose visitor page lacks them`
export const pagePolicyNotRecorded = (target: string): string =>
  `pages: ${target} was synced before the script sources it serves a site's pages with were recorded, so no page is checked for a script that ${NOT_IN_ORIVON}: check against a later Orivon with --target`

/** Said at the first `addModule` of a site whose code may make an audio worklet from text. */
export const workletPlaced = (pages: number): string =>
  `an audio worklet may be made from text here (addModule of a blob: address), which Orivon's policy refuses: ${counted(pages, 'page')} ${pages === 1 ? 'starts' : 'start'} with orivon-worklet/page.js, which has the worklet evaluate the text. A worklet whose code is a file of the site needs none of this`
export const workletShimNone = (folder: string): string =>
  `an audio worklet may be made from text here (addModule of a blob: address), which Orivon's policy refuses, and the orivon-shim at ${shown(folder)} has no script for it (its worklet/page and worklet/run): install the version this SDK names, or put the worklet's code in a file of the site`
/** Said of a page whose own policy was given what evaluating a worklet's text takes, by the page's path. */
export const workletPagePolicy = (line: number, added: readonly string[]): string =>
  `line ${String(line)}: the policy of this meta element runs a script of a blob: address, and an audio worklet made from text is evaluated in Orivon, so the built page's allows ${added.map((one) => `"${one}"`).join(' and ')} as well`
