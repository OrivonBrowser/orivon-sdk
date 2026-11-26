// Who may use the proxy. It listens on loopback for one developer's browser, so a request must be addressed to a loopback name, and
// a WebSocket, which the same-origin rule does not hold, must come from a page the proxy itself served or from a client that sends
// no Origin (a tool, not a browser). A page of another site whose name has been pointed at this computer is neither.
import { hostRefusal as refuseHost } from '../host-guard.ts'
import type { Refusal } from '../host-guard.ts'
import * as words from '../words.ts'

export type { Refusal }

const LOOPBACK_ORIGIN = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::(\d{1,5}))?$/i

/** What the proxy says to a request addressed to a name that is not a loopback one, or to none. */
export function hostRefusal (rawHeaders: readonly string[]): Refusal | undefined {
  return refuseHost(rawHeaders, { foreign: words.devProxyForeignHost, none: words.devProxyNoHost })
}

/** An upgrade is taken from no Origin, or from `http://` and a loopback name and `port`, the proxy's own. */
export function originRefusal (origin: string | undefined, port: number): Refusal | undefined {
  if (origin === undefined) return undefined
  const found = LOOPBACK_ORIGIN.exec(origin)
  if (found !== null && Number(found[1] ?? 80) === port) return undefined
  return { key: `origin:${origin}`, sentence: words.devProxyForeignOrigin(origin) }
}
