// What `check` says of the visitor page `build` places: one hint when a project that places it names no address to hand to Orivon. Its own
// files are no finding: `reach.ts` leaves them out of what it reads, so a script of the SDK is never judged as a script of the project.
import { gateOf } from '../config.ts'
import { hint } from '../findings.ts'
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'
import type { Context } from './context.ts'

/** A visitor on an ordinary domain has an address to be sent to only when `gate.address` names one; on a gateway or an `.eth` gateway the page knows it from where it is. */
export function visitorRules (ctx: Context): Finding[] {
  if (ctx.config.build === undefined) return []
  const gate = gateOf(ctx.config)
  return gate.mode === 'off' || gate.address !== undefined ? [] : [hint(words.CONFIG_FILE, words.reachVisitorNoAddress)]
}
