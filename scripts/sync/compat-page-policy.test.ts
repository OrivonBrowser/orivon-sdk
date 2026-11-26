import { describe, expect, it } from 'vitest'
import { readPagePolicy } from './compat-page-policy.ts'
import { CSP_SOURCE } from './orivon-fixture-csp.ts'
import { SyncError } from './sync-error.ts'

function failureOf (run: () => unknown): string {
  try {
    run()
  } catch (error) {
    if (error instanceof SyncError) return error.message
    throw error
  }
  return 'no failure'
}

describe('readPagePolicy', () => {
  it('lists the script sources a registered site\'s pages are served with, in the order the browser writes them', () => {
    expect(readPagePolicy(CSP_SOURCE)).toEqual({ scriptSources: ["'self'", "'unsafe-eval'", "'wasm-unsafe-eval'"] })
  })

  it('follows a list that changes, since it is read and not typed', () => {
    expect(readPagePolicy(CSP_SOURCE.replace(`"'wasm-unsafe-eval'"]`, `"'wasm-unsafe-eval'", "https://cdn.example"]`)).scriptSources).toEqual(["'self'", "'unsafe-eval'", "'wasm-unsafe-eval'", 'https://cdn.example'])
    expect(readPagePolicy(CSP_SOURCE.replace(`["'self'", "'unsafe-eval'", "'wasm-unsafe-eval'"] as const`, `["'self'"]`)).scriptSources).toEqual(["'self'"])
  })

  it('stops when the list is gone, renamed or no longer made of literals', () => {
    expect(failureOf(() => readPagePolicy(CSP_SOURCE.replaceAll('SCRIPT_SOURCES', 'SCRIPT_HOSTS')))).toContain('has no `const SCRIPT_SOURCES`')
    expect(failureOf(() => readPagePolicy(CSP_SOURCE.replace(`const SCRIPT_SOURCES = ["'self'", "'unsafe-eval'", "'wasm-unsafe-eval'"] as const`, `const SCRIPT_SOURCES = [SELF, "'unsafe-eval'"] as const`)))).toContain('SCRIPT_SOURCES[0] is not made of literals')
    expect(failureOf(() => readPagePolicy(CSP_SOURCE.replace(`const SCRIPT_SOURCES = ["'self'", "'unsafe-eval'", "'wasm-unsafe-eval'"] as const`, `const SCRIPT_SOURCES = { self: true } as const`)))).toContain('SCRIPT_SOURCES is not an array of string literals')
  })

  it('stops when the list no longer admits the site\'s own files, which every page rule takes for granted', () => {
    expect(failureOf(() => readPagePolicy(CSP_SOURCE.replace(`["'self'", "'unsafe-eval'", "'wasm-unsafe-eval'"] as const`, `["'unsafe-eval'"] as const`)))).toContain(`SCRIPT_SOURCES no longer lists "'self'"`)
  })

  it('stops when the list admits inline scripts, which every page rule takes as refused', () => {
    expect(failureOf(() => readPagePolicy(CSP_SOURCE.replace(`"'wasm-unsafe-eval'"] as const`, `"'wasm-unsafe-eval'", "'unsafe-inline'"] as const`)))).toContain(`SCRIPT_SOURCES now lists "'unsafe-inline'"`)
  })

  it('stops when script-src is built from another list, or admits inline scripts where it did not', () => {
    const said = 'cspHeaderValue no longer writes script-src as'
    expect(failureOf(() => readPagePolicy(CSP_SOURCE.replace('SCRIPT_SOURCES)', 'SCRIPT_SOURCES.slice(1))')))).toContain(said)
    expect(failureOf(() => readPagePolicy(CSP_SOURCE.replace(`[...SCRIPT_SOURCES, "'unsafe-inline'"] : SCRIPT_SOURCES`, 'SCRIPT_SOURCES : SCRIPT_SOURCES')))).toContain(said)
    expect(failureOf(() => readPagePolicy(CSP_SOURCE.replace('options.inlineScripts === true', 'true')))).toContain(said)
    expect(failureOf(() => readPagePolicy(CSP_SOURCE.replace("directive('script-src', ", "directive('script-src-elem', ")))).toContain(said)
  })

  it('stops when the function that writes the header is gone', () => {
    expect(failureOf(() => readPagePolicy(CSP_SOURCE.replace('export function cspHeaderValue', 'export function headerOf')))).toContain('has no function `cspHeaderValue`')
  })
})
