// What a protocol declares about the servers it reaches (`net`), read as the browser's manifest reader reads it: a list of at most
// `MAX_NET_NEEDS` needs, each a server in the grammar of `parseNetServer`, once, with a `why` of at most `MAX_NET_WHY` characters. The bounds
// and the grammar are the browser's own net-need.ts, copied by the sync; the members a need may carry come from the contracts' table.
import { MAX_NET_NEEDS, MAX_NET_SERVER, MAX_NET_WHY, parseNetServer } from '@orivon/standards'
import { isFields, problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import type { EntryContext } from './context.ts'
import { requiredTextRule } from './text.ts'

function needFindings (ec: EntryContext, at: string, need: unknown, seen: Set<string>): Finding[] {
  if (!isFields(need)) return [problem(MANIFEST_PATH, words.entryNotObject(at, need))]
  const known = ec.ctx.target.netNeedShape?.map((property) => property.name)
  const found = known === undefined ? [] : Object.keys(need).filter((key) => !known.includes(key)).map((key) => problem(MANIFEST_PATH, words.unknownField(at, key)))
  const server = need['server']
  const text = requiredTextRule(ec, `${at}.server`, server, MAX_NET_SERVER)
  found.push(...text)
  if (text.length === 0 && typeof server === 'string') {
    if (parseNetServer(server) === undefined) found.push(problem(MANIFEST_PATH, words.netServerGrammar(at, server)))
    else if (seen.has(server)) found.push(problem(MANIFEST_PATH, words.netServerRepeats(at, server)))
    seen.add(server)
  }
  if (need['optional'] !== undefined && typeof need['optional'] !== 'boolean') found.push(problem(MANIFEST_PATH, words.mustBeBoolean(`${at}.optional`, need['optional'])))
  found.push(...requiredTextRule(ec, `${at}.why`, need['why'], MAX_NET_WHY))
  return found
}

/** The list of servers a protocol entry declares; nothing for another type, whose `net` the shape check already refuses, and nothing for a target that has no `net`. */
export function netRule (ec: EntryContext): Finding[] {
  const net = ec.raw['net']
  if (ec.type !== 'protocol' || net === undefined || ec.ctx.target.integrationShape.types['protocol']?.some((property) => property.name === 'net') !== true) return []
  const field = `${ec.at}.net`
  if (!Array.isArray(net)) return [problem(MANIFEST_PATH, words.mustBeArray(field, net))]
  if (net.length > MAX_NET_NEEDS) return [problem(MANIFEST_PATH, words.listTooLong(field, net.length, MAX_NET_NEEDS))]
  const seen = new Set<string>()
  return net.flatMap((need: unknown, index) => needFindings(ec, `${field}[${String(index)}]`, need, seen))
}
