// Runs the official vectors of a code against what the page provided, the way the browser runs them when it installs the integration.
import { runConformance } from '@orivon/standards'
import type { ConformanceInvoke, ConformanceReport } from '@orivon/standards'
import type { TestHost } from './host.ts'

export interface VectorOptions {
  /** Also run the vectors that need the real network; the browser leaves them out of an install. */
  readonly includeLive?: boolean
  /** The clock the deadline of each call counts from, in milliseconds since the epoch; the default is now. */
  readonly now?: number
}

export interface VectorReport extends ConformanceReport {
  readonly code: string
  /** The line the browser logs when a vector fails, and an empty string when none did. */
  format(): string
}

const unavailable = (message: string): Error => Object.assign(new Error(message), { code: 'unavailable' })

/** The error as the browser carries it from the page: its own code when it has one, `unavailable` otherwise. */
function carried (error: unknown): Error {
  const code = (error as { code?: unknown } | null)?.code
  const message = error instanceof Error ? error.message : String(error)
  return Object.assign(new Error(message), { code: typeof code === 'string' ? code : 'unavailable' })
}

/**
 * Calls each vector of `code` on the function the page provided, with a context as the browser builds it for an install's test
 * (depth 1, the function's own deadline, the host's `use` and `progress`), and holds the answers to the standard's shapes.
 */
export async function runCodeVectors (testHost: TestHost, code: string, options: VectorOptions = {}): Promise<VectorReport> {
  const module = testHost.registry.lookup(code)
  if (module === null) throw new Error(`${code} has no standard here: a code the site defines needs its module: set createTestHost's siteDir, or give it in modules`)
  const invoke: ConformanceInvoke = async (fn, args) => {
    const call = testHost.provided[code]?.[fn]
    if (call === undefined) throw unavailable('the integration has not provided this code')
    const context = testHost.context({ deadlineMs: module.functions[fn]?.deadlineMs ?? 10_000, ...(options.now === undefined ? {} : { now: options.now }) })
    try {
      return await call(context, ...args)
    } catch (error) {
      throw carried(error)
    }
  }
  const report = await runConformance(module, invoke, { groups: testHost.registry.groupsFor(code), ...(options.includeLive === true ? { includeLive: true } : {}) })
  const format = (): string => report.failed.length === 0
    ? ''
    : `[integrations] ${testHost.entry.name} failed its tests for ${code}: ${report.failed.map((failure) => `${failure.fn} ${failure.reason}`).join('; ')}`
  return { ...report, code, format }
}
