// Who a server on loopback answers: a request addressed to `127.0.0.1`, `localhost` or `[::1]`, and no other name. The server of
// `preview` and the proxy of `dev` hold what a developer is working on, and a page of another site whose name has been pointed at
// this computer would otherwise read it through them; each says so in its own words.

export interface Refusal {
  /** What is said once in a log for each distinct value. */
  key: string
  sentence: string
}

/** What a refusal says: of a request with the host it names, and of one that names none. */
export interface HostWords {
  foreign: (host: string) => string
  none: string
}

/** `127.0.0.1`, `localhost` or `[::1]`, in any letter case, with or without a port. `localhost.` is refused: a name that is not these three, spelled as another. */
const LOOPBACK_HOST = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/i

/** A request addressed to anything but a loopback name, with no Host, or with two, is refused: a second one would be the one a server behind it read. */
export function hostRefusal (rawHeaders: readonly string[], say: HostWords): Refusal | undefined {
  const hosts: string[] = []
  for (let at = 0; at + 1 < rawHeaders.length; at += 2) if ((rawHeaders[at] ?? '').toLowerCase() === 'host') hosts.push(rawHeaders[at + 1] ?? '')
  if (hosts.length === 0) return { key: 'host:', sentence: say.none }
  if (hosts.length === 1 && LOOPBACK_HOST.test(hosts[0] ?? '')) return undefined
  const host = hosts.join(', ')
  return { key: `host:${host}`, sentence: say.foreign(host) }
}
