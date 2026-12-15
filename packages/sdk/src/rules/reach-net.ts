// The servers a site reaches, and whether its manifest declares them. A declared server is a `host:port` pattern of
// `capabilities.net.https.connect`, matched against the name the page asks for (the contracts' `HttpsCapability`): a name equals the
// pattern's host after lower-casing and dropping a trailing dot, a host of `*` is any name, and a port is `*`, one port or a range `lo-hi`.
// A pattern with a `*` beside other characters, such as `*.example.com`, matches nothing.
import { isFields } from '../findings.ts'
import type { Fields } from '../findings.ts'
import { libraryWrites } from '../framework-addresses.ts'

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

/** A host as a pattern is matched against it: ASCII letters in lower case, no brackets round an IPv6 address, no root dot. */
function normal (host: string): string {
  const lower = host.trim().replace(/[A-Z]/g, (letter) => letter.toLowerCase()).replace(/^\[(.*)\]$/, '$1')
  return lower.length > 1 && lower.endsWith('.') ? lower.slice(0, -1) : lower
}

/**
 * The server an `https:` address names, or undefined for any other address; with `scheme` `http`, an `http:` address, whose port
 * is 80 where it names none. A `wss:` address is not judged: `https.connect` opens no WebSocket.
 */
export function serverOf (address: string, scheme: 'https' | 'http' = 'https'): Server | undefined {
  if (!new RegExp(`^${scheme}:`, 'i').test(address) || !URL.canParse(address)) return undefined
  const url = new URL(address)
  const host = normal(url.hostname)
  const port = url.port === '' ? (scheme === 'https' ? 443 : 80) : Number(url.port)
  return { name: `${host.includes(':') ? `[${host}]` : host}:${String(port)}`, host, port }
}

/** The host and the port of a pattern, or undefined for text that is not one. An IPv6 host is written in brackets. */
function parsePattern (pattern: string): { host: string, port: string } | undefined {
  const text = pattern.trim()
  const bracketed = text.startsWith('[')
  const end = text.indexOf(']')
  if (bracketed && (end === -1 || text[end + 1] !== ':')) return undefined
  const split = bracketed ? end + 1 : text.lastIndexOf(':')
  const host = text.slice(0, split)
  const port = text.slice(split + 1)
  return split < 1 || port === '' || (!bracketed && host.includes(':')) ? undefined : { host: normal(host), port }
}

function portCovers (spec: string, port: number): boolean {
  if (spec === '*') return true
  const range = PORT.exec(spec)
  const low = Number(range?.[1])
  return range !== null && port >= low && port <= Number(range[2] ?? low)
}

/** Whether `server` is one a pattern of the list names. What is not a string, and what is not a pattern, names nothing. */
export function declares (patterns: readonly unknown[], server: Server): boolean {
  return patterns.some((pattern) => {
    const parsed = typeof pattern === 'string' ? parsePattern(pattern) : undefined
    if (parsed === undefined) return false
    return (parsed.host === '*' || (!parsed.host.includes('*') && parsed.host === server.host)) && portCovers(parsed.port, server.port)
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
    const host = normal(match[1] ?? '')
    const before = text.slice(Math.max(0, match.index - LOOKBACK), match.index - 1)
    if (!WRITTEN_AS_LINK.test(before) && !libraryWrites(host, match[2] ?? '')) names.add(host)
  }
  return [...names]
}
