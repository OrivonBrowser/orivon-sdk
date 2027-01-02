// Who may use the proxy. It listens on loopback for one developer's browser, so a request must be addressed to a loopback name and, from
// a page of another site, may only open a page; and a WebSocket, which the same-origin rule does not hold, must come from a page the
// proxy itself served or from a client that sends no Origin (a tool, not a browser): its Origin is judged alone, since the name a page
// reaches the proxy by is its own choice. A page of another site whose name has been pointed at this computer is none of these.
import { hostRefusal as refuseHost, requestRefusal as refuseRequest } from '../host-guard.ts'
import type { Asked, Refusal } from '../host-guard.ts'
import * as words from '../words.ts'

export type { Refusal }

const LOOPBACK_ORIGIN = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::(\d{1,5}))?$/i

/** What the proxy says to a request addressed to a name that is not a loopback one, or to none. */
export function hostRefusal (rawHeaders: readonly string[]): Refusal | undefined {
  return refuseHost(rawHeaders, { foreign: words.devProxyForeignHost, none: words.devProxyNoHost })
}

/** What the proxy says to a request, in the order a request is judged: the host it names, then whether it is another site's page asking for more than a page. */
export function requestRefusal (rawHeaders: readonly string[], asked: Asked): Refusal | undefined {
  return refuseRequest(rawHeaders, { foreign: words.devProxyForeignHost, none: words.devProxyNoHost, crossSite: words.devProxyCrossSite }, asked)
}

/** An upgrade is taken from no Origin, or from `http://` and a loopback name and `port`, the proxy's own. */
export function originRefusal (origin: string | undefined, port: number): Refusal | undefined {
  if (origin === undefined) return undefined
  const found = LOOPBACK_ORIGIN.exec(origin)
  if (found !== null && Number(found[1] ?? 80) === port) return undefined
  return { key: `origin:${origin}`, sentence: words.devProxyForeignOrigin(origin) }
}
