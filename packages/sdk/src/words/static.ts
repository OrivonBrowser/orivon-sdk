// What the static adapter says: of a project with no folder of pages, of a script it leaves as written, of a request its server
// refuses, and of the pages it makes again while `start` runs.
import { LOOPBACK_NAMES, NOT_IN_ORIVON, atLine, counted, list, shown } from './shared.ts'

export const staticNoPages = (folders: readonly string[]): string =>
  `found no folder of pages: none of ${folders.map((folder) => shown(folder)).join(', ')} holds an index.html; name the folder as "site" in orivon.json`
export const staticNotBuilt = (problems: number): string => `the pages were not built: ${counted(problems, 'problem')}, each said above`
export const staticInlineUnderBase = (line: number): string =>
  `the script written on ${atLine(line)} loads a Node module, electron or calls require(), and the page's <base> leads away from the page's own folder, so what the script imports could not be found: it was left as written and ${NOT_IN_ORIVON}; move it into a file, or take the <base> out`
export const staticScriptRepeats = (line: number, attributes: readonly string[]): string =>
  `the script on ${atLine(line)} loads a Node module, electron or calls require(), and its tag writes ${list(attributes, 'an attribute')} more than once, so pointing it at a bundle would leave the second copy to be read: it was left as written and ${NOT_IN_ORIVON}; write each attribute once`
export const staticChanged = (files: number): string => `${counted(files, 'file')} of the site changed: the open pages reload`
export const staticWatchFailed = (folder: string, reason: string): string => `cannot watch ${shown(folder)} (${reason}): the pages are served as they are now, and an edit needs start run again`
export const staticPassFailed = (reason: string): string => `could not make the pages again after an edit (${reason}): the pages are served as they were`

const ANSWERS_ONLY = `the server of the pages answers only requests addressed to ${LOOPBACK_NAMES}`

export const staticForeignHost = (host: string): string => `refused a request addressed to ${shown(host)}: ${ANSWERS_ONLY}`
export const staticNoHost = `refused a request that names no host: ${ANSWERS_ONLY}`
/** `mode` is the fetch mode the request names, empty when it names none. */
export const staticCrossSite = (mode: string): string =>
  `refused a request from a page of another site that was not opening a page (${mode === '' ? 'it names no fetch mode' : `its fetch mode is ${shown(mode)}`}): the server of the pages answers a page of another site only when it opens a page`
