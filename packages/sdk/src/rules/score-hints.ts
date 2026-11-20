// `check --score-hints`: what a Web3 Score provider is likely to read from the declaration, as hints and never as a
// rating: the level comes from the provider's own file. An entry is called eligible for Level 4 only when the browser's own
// reach table says it reaches no network of its own, or a protocol's empty `net` says so; any other entry that can reach a server gets the cap a
// provider puts on one that relies on a server.
import { protocolReachOf } from '@orivon/standards'
import { hint } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { placeholderGitFindings } from '../listing.ts'
import { CONFIG_FILE } from '../words.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import type { Context, EntryContext } from './context.ts'

/** The hint for one entry, or nothing for an entry whose type the target does not know or whose `net` is no list (a problem `check` already reports). */
function entryHint (ctx: Context, ec: EntryContext): string | undefined {
  const { at, raw, type } = ec
  if (type === undefined) return undefined
  const id = typeof raw['id'] === 'string' ? raw['id'] : at
  if (type === 'protocol') {
    const net = raw['net']
    if (net !== undefined && !Array.isArray(net)) return undefined
    const reach = protocolReachOf(net as readonly unknown[] | undefined)
    return reach === 'none' ? words.hintReachesNothing(at, id) : reach === 'named' ? words.hintNet(at, id) : words.hintAnyServer(at, id)
  }
  return ctx.target.reachClass?.[type] === 'logic' ? words.hintReachesNothing(at, id) : words.hintMayReach(at, id, type)
}

export function scoreHints (ctx: Context, entries: readonly EntryContext[]): Finding[] {
  const found: Finding[] = []
  if (ctx.config.listing?.git === undefined) found.push(hint(CONFIG_FILE, words.hintNoGit()))
  found.push(...placeholderGitFindings(ctx.config))
  for (const ec of entries) {
    const text = entryHint(ctx, ec)
    if (text !== undefined) found.push(hint(MANIFEST_PATH, text))
  }
  return found
}
