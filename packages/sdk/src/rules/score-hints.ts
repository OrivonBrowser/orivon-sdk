// `check --score-hints`: what a Web3 Score provider is likely to read from the declaration, as hints and never as a
// rating: the level comes from the provider's own file. An entry is called eligible for Level 4 only when the browser's own
// reach table says it reaches no network of its own; any other entry that can reach a server gets the cap a provider puts on one
// that relies on a server.
import { hint } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { gitFindings } from '../listing.ts'
import { PROJECT_FILE } from '../words.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import type { Context, EntryContext } from './context.ts'

/** The hint for one entry, or nothing for an entry whose type the target does not know. */
function entryHint (ctx: Context, ec: EntryContext): string | undefined {
  const { at, raw, type } = ec
  if (type === undefined) return undefined
  const id = typeof raw['id'] === 'string' ? raw['id'] : at
  return ctx.target.reachClass?.[type] === 'logic' ? words.hintReachesNothing(at, id) : words.hintMayReach(at, id, type)
}

export function scoreHints (ctx: Context, entries: readonly EntryContext[]): Finding[] {
  const found: Finding[] = []
  if (ctx.config.listing?.git === undefined) found.push(hint(PROJECT_FILE, words.hintNoGit()))
  found.push(...gitFindings(ctx.config))
  for (const ec of entries) {
    const text = entryHint(ctx, ec)
    if (text !== undefined) found.push(hint(MANIFEST_PATH, text))
  }
  return found
}
