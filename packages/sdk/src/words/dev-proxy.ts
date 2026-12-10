// What the proxy in front of a project's dev server says: in the log of `dev`, and to a browser when the dev server cannot answer.
// A sentence about a page starts with what the page's finding line names, as the sentences of words/build.ts do.
import { LOOPBACK_NAMES, NOT_IN_ORIVON, counted, shown } from './shared.ts'

const AS_IT_CAME = `so it was sent as it came: an inline script or an on... attribute in it ${NOT_IN_ORIVON}`

export const devProxyNotHttp = (address: string): string =>
  `the dev server at ${shown(address)} is not an http address, and the proxy that puts its pages under Orivon's policy speaks http only in this version: run the dev server without https`
export const devProxyUnreached = (address: string, code: string): string => `the dev server at ${address} did not answer: ${code}`
export const devProxyAnswers = (address: string): string => `the dev server at ${address} answers again`
/** The dev server answered, and what it answered is one the proxy cannot write to the browser (a status line or a header that Node refuses): said in place of a dev server that did not answer. */
export const devProxyUnwritable = (address: string, status: number, code: string): string =>
  `the dev server at ${address} answered ${String(status)}, but the proxy could not write that answer to the browser (${code}), so a 502 is sent in its place`
/**
 * The connection to the dev server closed while the body of a request was being sent, and no answer of the dev server had been read: a 502 in its place, said as
 * that. A dev server that answers a body that is too large before it has read it (a 413) and closes the connection can have its answer lost with the connection,
 * when the proxy's next write finds the connection closed before the answer is read. It is not said that the dev server did not answer: it was reached.
 */
export const devProxyClosedWhileSending = (address: string, code: string): string =>
  `the dev server at ${address} closed the connection while the body of a request was being sent (${code}), so a 502 is sent in its place: if the dev server answered before it read the body (a 413 for a body that is too large), that answer was lost with the connection`
/** Said once, in place of the findings of the pages after the first `pages`: a run prints those of the pages a developer opened first, and no more. */
export const devProxyFindingsCapped = (pages: number): string => `the proxy has printed findings for ${counted(pages, 'page')}, so it prints no more for other pages in this run`
/** What a kind of line the proxy prints for each different value is about, in the sentence that says the proxy prints no more of that kind. */
const KINDS = {
  host: 'requests addressed to a name that is not a loopback one, or to none',
  origin: 'WebSockets opened from another origin',
  mode: 'requests of another site\'s page that did not open a page',
  unwritable: 'answers of the dev server that it could not write to the browser',
  closed: 'connections of the dev server that closed while the body of a request was being sent'
} as const

export type LineKind = keyof typeof KINDS

/** Said once, in place of the lines of a kind after the first `count` different values of it: a run prints that many, and no more. */
export const devProxyKindCapped = (kind: LineKind, count: number): string =>
  `the proxy has printed ${String(count)} lines about ${KINDS[kind]}, one for each different value, so it prints no more of that kind in this run`
/** Said once, in place of the findings of the pages after the first `pages` that something other than the developer's own page or the developer asked for. */
export const devProxyNearFindingsCapped = (pages: number): string =>
  `the proxy has printed findings for ${counted(pages, 'page')} that something other than your own site's page or you asked for (a page on another port of this computer, a client that sends no fetch metadata), so it prints no more for those in this run`
/** Said once, in place of the lines that say the dev server stops answering and answers again, after the first `count` stops the developer's own requests found. */
export const devProxyReachCapped = (address: string, count: number): string =>
  `the dev server at ${address} has been found not answering ${counted(count, 'time')} in this run, so the proxy prints no more about whether it answers`
/** The same for the stops that every other request that is not another site's found: they are counted apart from the developer's own. */
export const devProxyNearReachCapped = (address: string, count: number): string =>
  `the dev server at ${address} has been found not answering ${counted(count, 'time')} by requests other than your own site's page or you (a page on another port of this computer, a client that sends no fetch metadata), so the proxy prints no more about whether it answers to those in this run`
/** Said once for a page, in place of the findings it has past the first `most`: `more` is how many of them the read that went past the bound had. `page` is shown as a request shows a path. */
export const devProxyPageFindingsCapped = (page: string, most: number, more: number): string =>
  `${page} has ${counted(more, 'more finding')} than the ${String(most)} the proxy prints for a page, so it prints no more for that page in this run`
export const devProxyNoManifest = 'this project has no manifest to answer with: its orivon.json could not be read, or is refused'
export const devProxyManifestFailed = (reason: string): string => `the manifest of this project could not be composed from orivon.json: ${reason}`
export const devProxyFailed = (reason: string): string => `the proxy failed on this request: ${reason}`
export const devProxyEncodingUnknown = (encoding: string): string => `has a ${shown(encoding)} compression the proxy does not decode, ${AS_IT_CAME}`
export const devProxyDecodeFailed = (encoding: string): string => `could not be decoded from its ${shown(encoding)} compression, ${AS_IT_CAME}`
/** A page asked for at an address that holds a control character, U+2028 or U+2029: no file of a site is named so, and a page of another site chooses the address. */
export const devProxyNotAPage = `has a control character, U+2028 or U+2029 in its address, which no page of a site has, ${AS_IT_CAME}`
export const devProxyFitFailed = (reason: string): string => `could not be fitted (${reason}), ${AS_IT_CAME}`

const ANSWERS_ONLY = `the proxy to the dev server answers only requests addressed to ${LOOPBACK_NAMES}`

export const devProxyForeignHost = (host: string): string =>
  `refused a request addressed to ${shown(host)}: ${ANSWERS_ONLY}, so a page of another site whose name has been pointed at this computer cannot reach the dev server through it`
export const devProxyNoHost = `refused a request that names no host: ${ANSWERS_ONLY}`
export const devProxyForeignOrigin = (origin: string): string =>
  `refused a WebSocket opened from ${shown(origin)}: the proxy to the dev server connects a WebSocket only for a page of its own, whose origin is http:// with ${LOOPBACK_NAMES} and the proxy's own port, or for a client that sends no origin`
/** `mode` is the fetch mode the request names, empty when it names none. */
export const devProxyCrossSite = (mode: string): string =>
  `refused a request from a page of another site that was not opening a page (${mode === '' ? 'it names no fetch mode' : `its fetch mode is ${shown(mode)}`}): the proxy to the dev server answers a page of another site only when it opens a page, so nothing else that page sends reaches the dev server`
export const devProxyTooLarge = (bytes: number): string =>
  `is more than ${String(bytes / 1024 / 1024)} MiB, as much of a page as the proxy holds to fit it, ${AS_IT_CAME}`
