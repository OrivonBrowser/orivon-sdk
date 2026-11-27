// What the proxy in front of a project's dev server says: in the log of `dev`, and to a browser when the dev server cannot answer.
// A sentence about a page starts with what the page's finding line names, as the sentences of words/build.ts do.
import { LOOPBACK_NAMES, NOT_IN_ORIVON, shown } from './shared.ts'

const AS_IT_CAME = `so it was sent as it came: an inline script or an on... attribute in it ${NOT_IN_ORIVON}`

export const devProxyNotHttp = (address: string): string =>
  `the dev server at ${shown(address)} is not an http address, and the proxy that puts its pages under Orivon's policy speaks http only in this version: run the dev server without https`
export const devProxyUnreached = (address: string, code: string): string => `the dev server at ${address} did not answer: ${code}`
export const devProxyAnswers = (address: string): string => `the dev server at ${address} answers again`
export const devProxyNoManifest = 'this project has no manifest to answer with: its manifest source could not be read'
export const devProxyManifestFailed = (reason: string): string => `the manifest source of this project could not be read: ${reason}`
export const devProxyFailed = (reason: string): string => `the proxy failed on this request: ${reason}`
export const devProxyEncodingUnknown = (encoding: string): string => `has a ${shown(encoding)} compression the proxy does not decode, ${AS_IT_CAME}`
export const devProxyDecodeFailed = (encoding: string): string => `could not be decoded from its ${shown(encoding)} compression, ${AS_IT_CAME}`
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
