// The servers a site reaches, and whether its manifest declares them. A declared server is a `host:port` pattern of
// `capabilities.net.https.connect`, matched against the name the page asks for (the contracts' `HttpsCapability`): a name equals the
// pattern's host after lower-casing and dropping a trailing dot, a host of `*` is any name or public address, `*.example.com` is every name with one label
// or more before `example.com` and not `example.com` itself, and neither reaches this computer or an address that is no public one (`wildcardReaches`). A port
// is `*`, one port or a range `lo-hi`, except that a reserved port is reached only by a pattern that writes it as one number. A host that writes `*` any other
// way matches nothing, since the manifest may not write it (`host-pattern.ts`).
import { isFields } from '../findings.ts'
import type { Fields } from '../findings.ts'
import { libraryWrites } from '../framework-addresses.ts'
import { normalizeHost } from '../synced/canonical-host.ts'
import { hostSpecOf, parsePattern, wildcardReaches } from './host-pattern.ts'
import type { HostSpec } from './host-pattern.ts'

export interface Server {
  /** `host:port`, the way a pattern writes it. */
  name: string
  host: string
  port: number
}

const PORT = /^([1-9][0-9]{0,4})(?:-([1-9][0-9]{0,4}))?$/
/** An `https://` address with a quote right before it, so one that starts a string: its host, and the rest of it up to the end of the string. */
const SCRIPT_ADDRESS = /(?<=["'`])https:\/\/((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,})(?![a-z0-9.-])([^\s"'`\\]*)/gi
/**
 * What stands before the quote of an address written as a link: a property or an attribute named `href` or `link`, in a script, in HTML or JSON
 * a script holds (its quotes may be escaped), or as the name in a pair of an attribute list.
 */
const WRITTEN_AS_LINK = /(?:\b(?:href|link)\s*[:=]|["'](?:href|link)\\*["']\s*[:=,])\s*\\*$/
const LOOKBACK = 24

/**
 * The server an `https:` address names, or undefined for any other address; with `scheme` `http`, an `http:` address, whose port
 * is 80 where it names none. A `wss:` address is not judged: `https.connect` opens no WebSocket.
 */
export function serverOf (address: string, scheme: 'https' | 'http' = 'https'): Server | undefined {
  if (!new RegExp(`^${scheme}:`, 'i').test(address) || !URL.canParse(address)) return undefined
  const url = new URL(address)
  const host = normalizeHost(url.hostname)
  const port = url.port === '' ? (scheme === 'https' ? 443 : 80) : Number(url.port)
  return { name: `${host.includes(':') ? `[${host}]` : host}:${String(port)}`, host, port }
}

/**
 * Whether a port the pattern writes covers `port`: `*`, one port or a range. A `reserved` port (mail, DNS, IRC and the remote-access ports, which
 * the browser keeps closed to a pattern that does not name them) is covered only by a pattern that writes it as one number, never by `*` and
 * never by a range that holds it.
 */
function portCovers (spec: string, port: number, reserved: readonly number[]): boolean {
  const closed = reserved.includes(port)
  if (spec === '*') return !closed
  const range = PORT.exec(spec)
  if (range === null) return false
  const [low, high] = [Number(range[1]), Number(range[2] ?? range[1])]
  return closed ? low === port && high === port : port >= low && port <= high
}

/** Whether a host the pattern writes covers `host`: `*` covers a name or a public address, `*.example.com` covers `a.example.com` and `a.b.example.com` and never `example.com`, and neither covers this computer or a private address. */
function hostCovers (spec: HostSpec, host: string): boolean {
  switch (spec.kind) {
    case 'any': return wildcardReaches(host)
    case 'name': return spec.host === host
    case 'sub-domain': return wildcardReaches(host) && host.length > spec.rest.length + 1 && host.endsWith(`.${spec.rest}`)
    case 'refused': return false
  }
}

/** Whether `server` is one a pattern of the list names; `reserved` are the ports a pattern reaches only by writing them as one number. What is not a string, and what is not a pattern, names nothing. */
export function declares (patterns: readonly unknown[], server: Server, reserved: readonly number[]): boolean {
  return patterns.some((pattern) => {
    const parsed = typeof pattern === 'string' ? parsePattern(pattern) : undefined
    return parsed !== undefined && hostCovers(hostSpecOf(parsed.host), normalizeHost(server.host)) && portCovers(parsed.port, server.port, reserved)
  })
}

const capabilitiesOf = (manifest: Fields): Fields | undefined => (isFields(manifest['capabilities']) ? manifest['capabilities'] : undefined)

/** The patterns of `capabilities.net.https.connect`, or none when the manifest writes no list there. */
export function declaredServers (manifest: Fields): unknown[] {
  const net = capabilitiesOf(manifest)?.['net']
  const https = isFields(net) ? net['https'] : undefined
  const list = isFields(https) ? https['connect'] : undefined
  return Array.isArray(list) ? list : []
}

/** Whether the manifest writes a `net` under `capabilities`, whatever it holds. */
export const declaresNet = (manifest: Fields): boolean => capabilitiesOf(manifest)?.['net'] !== undefined

/**
 * The names of the servers a script's text holds as an `https://` address that starts a string, lower-cased, in the order written and
 * without repeats. An address in the middle of a string is a sentence that mentions it; the value of an `href` is a link, which loads
 * nothing; and an address a known library writes in its own messages (`libraryWrites`) is not the site's.
 */
export function scriptServers (text: string): string[] {
  const names = new Set<string>()
  for (const match of text.matchAll(SCRIPT_ADDRESS)) {
    const host = normalizeHost(match[1] ?? '')
    const before = text.slice(Math.max(0, match.index - LOOKBACK), match.index - 1)
    if (!WRITTEN_AS_LINK.test(before) && !libraryWrites(host, match[2] ?? '')) names.add(host)
  }
  return [...names]
}
