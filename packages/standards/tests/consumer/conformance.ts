import { createOfficialRegistry, runConformance } from '@orivon/standards'
import type { ConformanceReport } from '@orivon/standards'

type Implementation = Readonly<Record<string, (...args: readonly unknown[]) => Promise<unknown>>>

/** Runs the official vectors of `code` against an implementation, function by function; undefined when Orivon has no such code. */
export async function runVectors (code: string, implementation: Implementation): Promise<ConformanceReport | undefined> {
  const module = createOfficialRegistry().lookup(code)
  if (module === null) return undefined
  return runConformance(module, async (fn, args) => {
    const call = implementation[fn]
    if (call === undefined) throw new Error(`the implementation has no function ${fn}`)
    return call(...args)
  })
}
