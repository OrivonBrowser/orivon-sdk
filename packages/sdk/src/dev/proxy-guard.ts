// Who may use the proxy. It listens on loopback for one developer's browser, so a request must be addressed to a loopback name, and
// a WebSocket, which the same-origin rule does not hold, must come from a page the proxy itself served or from a client that sends
// no Origin (a tool, not a browser). A page of another site whose name has been pointed at this computer is neither.
import * as words from '../words.ts'

export interface Refusal {
  /** What is said once in the log for each distinct value. */
  key: string
  sentence: string
}

/** `127.0.0.1`, `localhost` or `[::1]`, in any letter case, with or without a port. `localhost.` is refused: a name that is not these three, spelled as another. */
const LOOPBACK_HOST = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/i
const LOOPBACK_ORIGIN = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::(\d{1,5}))?$/i

/** A request addressed to anything but a loopback name, with no Host, or with two, is refused: a second one would be the one a dev server read. */
export function hostRefusal (rawHeaders: readonly string[]): Refusal | undefined {
  const hosts: string[] = []
  for (let at = 0; at + 1 < rawHeaders.length; at += 2) if ((rawHeaders[at] ?? '').toLowerCase() === 'host') hosts.push(rawHeaders[at + 1] ?? '')
  if (hosts.length === 0) return { key: 'host:', sentence: words.devProxyNoHost }
  if (hosts.length === 1 && LOOPBACK_HOST.test(hosts[0] ?? '')) return undefined
  const host = hosts.join(', ')
  return { key: `host:${host}`, sentence: words.devProxyForeignHost(host) }
}

/** An upgrade is taken from no Origin, or from `http://` and a loopback name and `port`, the proxy's own. */
export function originRefusal (origin: string | undefined, port: number): Refusal | undefined {
  if (origin === undefined) return undefined
  const found = LOOPBACK_ORIGIN.exec(origin)
  if (found !== null && Number(found[1] ?? 80) === port) return undefined
  return { key: `origin:${origin}`, sentence: words.devProxyForeignOrigin(origin) }
}
