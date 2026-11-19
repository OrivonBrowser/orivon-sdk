// What the targeted Orivon will not run: a type it lacks (reported with the shape), a hosting it does not run for the
// type, and a code it does not have that nothing in the manifest defines.
import { effectiveHosting, nameOf } from '../compat.ts'
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import { targetHasCodeRule } from './codes.ts'
import type { EntryContext } from './context.ts'

export function hostingRule (ec: EntryContext): Finding[] {
  const { type, raw, ctx, at } = ec
  if (type === undefined) return []
  const hosting = effectiveHosting(ctx.target, type, raw['hosting'], raw['entry'] !== undefined || raw['module'] !== undefined)
  const runs = ctx.target.runnable[type] ?? []
  if (hosting === undefined || runs.includes(hosting)) return []
  return [problem(MANIFEST_PATH, words.hostingNotRun(at, type, hosting, runs, nameOf(ctx.target)))]
}

/** Each code the entry names, in `uses` or `codes`, that the target lacks. */
export function codesKnownRule (ec: EntryContext): Finding[] {
  const found: Finding[] = []
  for (const key of ['uses', 'codes']) {
    const list = ec.raw[key]
    if (!Array.isArray(list)) continue
    list.forEach((item: unknown, index) => {
      const code = key === 'uses' ? (item as { code?: unknown } | null)?.code : item
      found.push(...targetHasCodeRule(ec.ctx, `${ec.at}.${key}[${String(index)}]${key === 'uses' ? '.code' : ''}`, code))
    })
  }
  return found
}

export function compatRules (ec: EntryContext): Finding[] {
  return [...hostingRule(ec), ...codesKnownRule(ec)]
}
