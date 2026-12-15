// The host of a `host:port` pattern of `capabilities.net`, and what it may be. A host is a name or an address, `*` for any public
// address, or a sub-domain wildcard, `*.example.com`, for every name with one label or more before the domain, the domain itself
// not among them. A `*` anywhere else is refused, and so is a wildcard over a public suffix (`*.co.uk`, `*.github.io`, by the
// whole public suffix list with its private section), an address, a name of one label or what is not a name: it would reach what its
// author did not mean. The one reader of a pattern here: the rule that refuses and the matcher that reaches both ask `hostSpecOf`.
import { parse } from 'tldts'
import { classifyAddress } from '../synced/address.ts'
import { normalizeHost } from '../synced/canonical-host.ts'

/** Why a host that writes `*` may not be declared; each has its own words. */
export type HostRefusal = 'star-misplaced' | 'public-suffix' | 'address' | 'one-label' | 'not-a-name'

/** What the host of a pattern is. `rest` of a refusal is what the words name: the domain after the last label that holds a `*` where that is a domain a wildcard could name (else empty), the suffix, the address or the name. */
export type HostSpec =
  | { kind: 'any' }
  | { kind: 'name', host: string }
  | { kind: 'sub-domain', rest: string }
  | { kind: 'refused', why: HostRefusal, rest: string }

/** `host` as every host is read: letters in lower case, no brackets, no root dot. The dot of `*.` is the wildcard's, so it stays. */
const readHost = (host: string): string => (host.trim() === '*.' ? '*.' : normalizeHost(host))

/** The host and the port of a pattern, the host as every host is read, or undefined for text that is not one. An IPv6 host is written in brackets. */
export function parsePattern (pattern: string): { host: string, port: string } | undefined {
  const text = pattern.trim()
  const bracketed = text.startsWith('[')
  const end = text.indexOf(']')
  if (bracketed && (end === -1 || text[end + 1] !== ':')) return undefined
  const split = bracketed ? end + 1 : text.lastIndexOf(':')
  const host = text.slice(0, split)
  const port = text.slice(split + 1)
  return split < 1 || port === '' || (!bracketed && host.includes(':')) ? undefined : { host: readHost(host), port }
}

/** A public suffix by the whole list, the private section included, as the browser reads it: a name no site can own. */
function isPublicSuffix (name: string): boolean {
  const parsed = parse(name, { allowPrivateDomains: true })
  return parsed.domain === null && (parsed.isIcann === true || parsed.isPrivate === true)
}

/** The registrable domain the labels after the last one that holds a `*` make, or empty where they make none. */
function domainAfterStar (host: string): string {
  const labels = host.split('.')
  const last = labels.findLastIndex((label) => label.includes('*'))
  const tail = labels.slice(last + 1).join('.')
  return parse(tail, { allowPrivateDomains: true }).domain === tail ? tail : ''
}

/** What `host`, as `parsePattern` gives it, is. */
export function hostSpecOf (host: string): HostSpec {
  if (host === '*') return { kind: 'any' }
  if (!host.includes('*')) return { kind: 'name', host }
  const rest = host.slice(2)
  if (!host.startsWith('*.') || rest.includes('*') || rest.split('.').includes('')) return { kind: 'refused', why: 'star-misplaced', rest: domainAfterStar(host) }
  if (classifyAddress(rest) !== 'unparseable') return { kind: 'refused', why: 'address', rest }
  if (isPublicSuffix(rest)) return { kind: 'refused', why: 'public-suffix', rest }
  if (!rest.includes('.')) return { kind: 'refused', why: 'one-label', rest }
  return parse(rest, { allowPrivateDomains: true }).domain === null ? { kind: 'refused', why: 'not-a-name', rest } : { kind: 'sub-domain', rest }
}
