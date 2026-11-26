// What the page fitting says: `fitPage` and `fitTree` make an HTML page fit the policy Orivon serves a registered site
// under (no inline script, no `on...=` attribute), and say what they could not move. A finding names its page, so each
// sentence starts with the line.
import { shown } from './shared.ts'

const at = (line: number): string => `line ${String(line)}`
/** The clause that bounds each warning: the policy is the one of a registered site in Orivon, not of any other host. */
const NOT_IN_ORIVON = 'will not run in Orivon'

export const pageNotUtf8 = `is not valid UTF-8 text, so it was left as written: an inline script or an on... attribute in it ${NOT_IN_ORIVON}`
export const pageBaseOutside = (line: number, href: string): string =>
  `${at(line)}: <base href=${shown(href)}> points outside the site, so no relative address of this page can reach a file of the site: the page was left as written and ${NOT_IN_ORIVON}`
export const pageImportMap = (line: number): string =>
  `${at(line)}: an inline import map ${NOT_IN_ORIVON}: a browser reads an import map from the page only, never from a file, and the policy of a registered site refuses inline scripts, so write the addresses of the modules in full`
export const pageSpeculationRules = (line: number): string =>
  `${at(line)}: inline speculation rules ${NOT_IN_ORIVON}: the policy of a registered site refuses them`
export const pageJavascriptAddress = (line: number, element: string, attribute: string): string =>
  `${at(line)}: the ${attribute} of <${element}> is a javascript: address, which ${NOT_IN_ORIVON}: the policy of a registered site refuses it, so use an event listener`
export const pageUnclosedScript = (line: number): string =>
  `${at(line)}: this <script> is never closed, so no browser runs it and it was left as written: close it with </script>`
export const pageManifestLinkElsewhere = (line: number, href: string): string =>
  `${at(line)}: the orivon-manifest link names ${shown(href)}, which does not resolve to the .well-known/orivon.json at the root of this site, so Orivon would not find the manifest from this page: point it there, or remove it and let the link be written`
export const pageCurrentScript = (line: number): string =>
  `${at(line)}: this script reads document.currentScript: it still names the script element, which now has a src and no text`
export const pageImportMeta = (line: number): string =>
  `${at(line)}: this script reads import.meta: import.meta.url now names the file the script was moved to, not the page`
export const pageHandlersMoved = (count: number, file: string): string =>
  `${String(count)} on... attribute${count === 1 ? ' was' : 's were'} moved into ${file}, which attaches ${count === 1 ? 'it as a listener' : 'them as listeners'} once the page is read: this, event and return false work as they did; the attribute's own scope (document, the form and the element as bare names) does not, and an event that fires before the page is read is missed, except the load of a stylesheet or an image`
export const pageMetaPolicyPatched = (line: number): string =>
  `${at(line)}: the script-src of this meta policy had no 'self', which would refuse the files the scripts were moved to, so 'self' was added`
export const pageMetaPolicyStrictDynamic = (line: number): string =>
  `${at(line)}: the script-src of this meta policy has 'strict-dynamic', which ignores 'self', so the files the scripts were moved to are refused by it: remove the policy from the page`
export const pageMetaPolicyUnpatched = (line: number): string =>
  `${at(line)}: the script-src of this meta policy has no 'self' and could not be edited where it is written, so the files the scripts were moved to are refused by it: add 'self' to it`
/** The finding is about the file that holds the name; nothing is written, so no page refers to a file that is not its own. */
export const pageFileTaken = 'has other content, and fitting the pages of this site would write a file of this name: nothing was written; rename this file'
