// How the proxy reaches the dev server. The address is the project's own and may be `localhost`: a dev server listens on
// 127.0.0.1 or on ::1 by what its framework and this computer decide, and `localhost` names one of them or both by this computer's
// own file, so the proxy tries the loopback of each family it names, then the one it does not.
import { lookup as resolve } from 'node:dns'
import type { LookupAddress } from 'node:dns'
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
      if (options.all === true) callback(null, wanted)
      else if (first !== undefined) callback(null, first.address, first.family)
      else callback(new Error(`no loopback address of family ${String(options.family)}`), '')
    })
  }
}

const lookup = lookupWithLoopbacks()

/** What `http.request` and `net.connect` take to reach the target: every address `lookup` gives is tried in turn. */
export const reaching = (target: Target): { host: string, port: number, lookup: LookupFunction, autoSelectFamily: true } =>
  ({ host: target.host, port: target.port, lookup, autoSelectFamily: true })
