// `check --score-hints`: what a Web3 Score provider is likely to read from the declaration, as hints and never as a
// rating: the level comes from the provider's own file.
import { hint } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { placeholderGitFindings } from '../listing.ts'
import { CONFIG_FILE } from '../words.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import type { Context } from './context.ts'

export function scoreHints (ctx: Context, entries: readonly { at: string, raw: Record<string, unknown> }[]): Finding[] {
  const found: Finding[] = []
  if (ctx.config.listing?.git === undefined) found.push(hint(CONFIG_FILE, words.hintNoGit()))
  found.push(...placeholderGitFindings(ctx.config))
  for (const { at, raw } of entries) {
    const id = typeof raw['id'] === 'string' ? raw['id'] : at
    const net = Array.isArray(raw['net']) ? raw['net'].length : 0
    const uses = Array.isArray(raw['uses']) ? raw['uses'].length : 0
    if (net > 0) found.push(hint(MANIFEST_PATH, words.hintNet(at, id)))
    else if (uses > 0) found.push(hint(MANIFEST_PATH, words.hintUsesOnly(at, id)))
  }
  return found
}
