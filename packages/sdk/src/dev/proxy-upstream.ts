// How the proxy reaches the dev server. The address is the project's own and may be `localhost`: a dev server listens on
// 127.0.0.1 or on ::1 by what its framework and this computer decide, and `localhost` names one of them or both by this computer's
// own file, so a connection tries the loopback of each family it names, then the one it does not. The address where the dev server
// was found is tried first, with a window that a program left unscheduled on a loaded machine does not outlast.
import { lookup as resolve } from 'node:dns'
import type { LookupAddress } from 'node:dns'
import { Agent } from 'node:http'
import type { LookupFunction } from 'node:net'

export interface Target {
  host: string
  port: number
  /** `host:port`, as a sentence names the dev server. */
  label: string
}

export function targetOf (upstream: URL): Target {
  const port = upstream.port === '' ? 80 : Number(upstream.port)
  return { host: upstream.hostname.replace(/^\[|\]$/g, ''), port, label: `${upstream.hostname}:${String(port)}` }
}

const LOOPBACKS: readonly LookupAddress[] = [{ address: '127.0.0.1', family: 4 }, { address: '::1', family: 6 }]

/** What a lookup that names no address ends in, in every form a caller asks in: the error Node's own lookup gives for a name nobody holds. */
const notFound = (host: string): NodeJS.ErrnoException =>
  Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: 'ENOTFOUND', syscall: 'getaddrinfo', hostname: host })

const isLocalhost = (host: string): boolean => host.toLowerCase().replace(/\.$/, '') === 'localhost'

/** `base` (this computer's own lookup by default), except that `localhost` also names the loopback of each family `base` left out. */
export function lookupWithLoopbacks (base: LookupFunction = resolve as LookupFunction): LookupFunction {
  return (host, options, callback) => {
    if (!isLocalhost(host)) {
      base(host, options, callback)
      return
    }
    base(host, { ...options, all: true, family: 0 }, (_error, named) => {
      const known = Array.isArray(named) ? named : []
      const missing = LOOPBACKS.filter((loopback) => !known.some((address) => address.family === loopback.family))
      const wanted = [...known, ...missing].filter((address) => options.family === undefined || options.family === 0 || address.family === options.family)
      const first = wanted[0]
      if (first === undefined) callback(notFound(host), options.all === true ? [] : '')
      else if (options.all === true) callback(null, wanted)
      else callback(null, first.address, first.family)
    })
  }
}

const lookup = lookupWithLoopbacks()

/** A loopback address: the only kind the proxy takes as where the dev server answered. */
const isLoopback = (address: string): boolean => /^127\./.test(address) || address === '::1'

/**
 * How long one address of `localhost` has to connect before the next is tried alongside it. Node's own is 250 ms, and a program that
 * is not scheduled for longer than that on a loaded computer finds a connection that had succeeded timed out (the error is ETIMEDOUT);
 * a loopback address answers or refuses at once, so a long window costs nothing.
 */
export const LOOPBACK_WINDOW_MS = 10_000

/** `base`, with `preferred` moved to the front of the addresses it names when it names it: a connection tries them in order. */
function foundFirst (base: LookupFunction, preferred: () => string | undefined): LookupFunction {
  return (host, options, callback) => {
    base(host, { ...options, all: true }, (error, named) => {
      const list = Array.isArray(named) ? named : []
      const at = preferred()
      const found = at === undefined ? undefined : list.find((address) => address.address === at)
      const wanted = found === undefined ? list : [found, ...list.filter((address) => address !== found)]
      const first = wanted[0]
      if (first === undefined) callback(error ?? notFound(host), options.all === true ? [] : '')
      else if (options.all === true) callback(null, wanted)
      else callback(null, first.address, first.family)
    })
  }
}

/** What `http.request` and `net.connect` take to reach `target`: every address `names` gives is tried in turn. */
export interface Connecting {
  host: string
  port: number
  lookup: LookupFunction
  autoSelectFamily: true
  autoSelectFamilyAttemptTimeout?: number
}

const connectingTo = (target: Target, names: LookupFunction): Connecting =>
  ({ host: target.host, port: target.port, lookup: names, autoSelectFamily: true, ...(isLocalhost(target.host) ? { autoSelectFamilyAttemptTimeout: LOOPBACK_WINDOW_MS } : {}) })

/** Where `target` is reached with this computer's own lookup and no address preferred: what a wait for the dev server tries. */
export const reaching = (target: Target): Connecting => connectingTo(target, lookup)

export interface Upstream {
  target: Target
  /** What a new connection to the dev server is made with: the address it last answered at comes first. */
  connecting: () => Connecting
  /** Where the dev server's wait found it. A loopback address is tried first from now on, whatever was tried first before; anything else, or nothing, changes nothing. */
  found: (address: string | undefined) => void
  /** Where an answer came from. The same, but only while no address is known: an answer from another program at the same port, while the dev server restarts, must not move the proxy to it. */
  learned: (address: string | undefined) => void
}

/** The dev server at `upstream`; `names` is how its host becomes addresses (this computer's own lookup by default). */
export function reachUpstream (upstream: URL, names: LookupFunction = lookup): Upstream {
  const target = targetOf(upstream)
  let at: string | undefined
  const ordered = foundFirst(names, () => at)
  const take = (address: string | undefined): void => { if (address !== undefined && isLoopback(address)) at = address }
  return {
    target,
    connecting: () => connectingTo(target, ordered),
    found: take,
    learned: (address) => { if (at === undefined) take(address) }
  }
}

export interface PoolLimits {
  /** Connections open at once to the dev server; a request past it waits for one. */
  maxSockets: number
  /** Connections kept idle, ready for the next request. */
  maxFreeSockets: number
  /** Milliseconds an idle connection is kept; one that waits for an answer is not ended by it. */
  timeout: number
}

/** A browser opens six connections to an address at most, so this is room for several pages and the hot-reload streams of each. */
export const POOL_LIMITS: PoolLimits = { maxSockets: 64, maxFreeSockets: 8, timeout: 30_000 }

/** The connections kept to the dev server for the requests that can be repeated. */
export const createPool = (limits: PoolLimits = POOL_LIMITS): Agent => new Agent({ keepAlive: true, ...limits })
