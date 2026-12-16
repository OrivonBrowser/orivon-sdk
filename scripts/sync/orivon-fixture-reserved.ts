// The browser's list of ports a connect pattern reaches only by writing the port as one number, in the smallest form that has its
// shape, for the tests of the sync: the set, the question whether a port is in it, and the question whether one pattern writes a port
// as one number.
export const RESERVED_PORTS_SOURCE = `import type { ParsedPattern } from './connect-patterns.js'
import { parsePortSpec } from './connect-patterns.js'

/** The ports with a real outbound abuse history and no legitimate use from a page's own network grant. */
export const RESERVED_PORTS: ReadonlySet<number> = new Set([
  23, // telnet
  25, 465, 587, // SMTP, SMTPS, submission
  53, // DNS
  139, 445, // NetBIOS session service, SMB
  3389, // RDP
  6667, 6697 // IRC, IRC over TLS
])

export function isReservedPort (port: number): boolean {
  return RESERVED_PORTS.has(port)
}

/** Whether ONE pattern gives \`port\` as a single literal, never \`*\` and never a range that happens to contain it. */
export function patternNamesPortExactly (pattern: ParsedPattern | null, port: number): boolean {
  if (pattern === null) return false
  const spec = parsePortSpec(pattern.port)
  return spec !== null && spec !== 'any' && spec.lo === port && spec.hi === port
}
`
