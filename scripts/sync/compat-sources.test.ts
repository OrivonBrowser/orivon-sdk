import { describe, expect, it } from 'vitest'
import { DATA_WHEN_NO_CODE, readHostingRule, readRunnable } from './compat-sources.ts'
import { INSTALL_PLAN, MANIFEST_LOADER } from './orivon-fixture.ts'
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

const withTable = (body: string): string => `const RUNNABLE = ${body}\n`

describe('readRunnable', () => {
  it('reads each type with its hostings, in the order the source lists them', () => {
    expect(readRunnable(INSTALL_PLAN)).toEqual({
      'data-gathering': ['page'],
      'name-resolution': ['page', 'component'],
      extension: ['none'],
      protocol: ['page', 'component']
    })
    expect(Object.keys(readRunnable(INSTALL_PLAN))).toEqual(['data-gathering', 'name-resolution', 'extension', 'protocol'])
  })

  it('reads a table written with as const, satisfies, parentheses and either kind of key', () => {
    expect(readRunnable(withTable("{ 'a-b': ['page'], c: [] } as const"))).toEqual({ 'a-b': ['page'], c: [] })
    expect(readRunnable(withTable("({ a: ['data'] }) satisfies Table"))).toEqual({ a: ['data'] })
  })

  it('names the file when there is no RUNNABLE at all', () => {
    expect(failureOf(() => readRunnable('export const OTHER = {}\n'))).toBe(
      'src/main/integrations/install-plan.ts: has no `const RUNNABLE`: the generator in scripts/sync/ has to learn the new shape'
    )
  })

  it('refuses a table that is not an object literal, and says what it found', () => {
    expect(failureOf(() => readRunnable(withTable('makeTable()')))).toContain('RUNNABLE is not an object literal (makeTable())')
    expect(failureOf(() => readRunnable(withTable('new Map()')))).toContain('RUNNABLE is not an object literal')
  })

  it('refuses a member that is not `type: [hostings]`', () => {
    expect(failureOf(() => readRunnable(withTable("{ ...OTHER, a: ['page'] }")))).toContain('RUNNABLE has a member that is not `type: [hostings]` (...OTHER)')
    expect(failureOf(() => readRunnable(withTable("{ [key]: ['page'] }")))).toContain('RUNNABLE has a member that is not `type: [hostings]`')
    expect(failureOf(() => readRunnable(withTable('{ method () { return [] } }')))).toContain('RUNNABLE has a member that is not `type: [hostings]`')
  })

  it('refuses a value that is not an array of string literals, naming the type', () => {
    expect(failureOf(() => readRunnable(withTable("{ a: 'page' }")))).toContain('RUNNABLE.a is not an array of string literals')
    expect(failureOf(() => readRunnable(withTable('{ a: [PAGE] }')))).toContain('RUNNABLE.a[0] is not made of literals (PAGE)')
    expect(failureOf(() => readRunnable(withTable("{ a: ['page', 1] }")))).toContain('RUNNABLE.a is not an array of string literals')
  })
})

describe('readHostingRule', () => {
  it('reads the cases of the switch and its default, a data gatherer\'s choice recorded by its own word', () => {
    expect(readHostingRule(MANIFEST_LOADER)).toEqual({
      byType: { 'data-gathering': DATA_WHEN_NO_CODE, tunnel: 'component', protocol: 'component' },
      fallback: 'page'
    })
    expect(DATA_WHEN_NO_CODE).toBe('data-when-no-entry-or-module')
  })

  it('reads cases that share one branch, as the real source lists web3-score, standard, catalogue and search', () => {
    const shared = MANIFEST_LOADER.replace("case 'tunnel': case 'protocol': return 'component'", "case 'web3-score':\n    case 'standard':\n    case 'search': return 'data'")
    expect(readHostingRule(shared).byType).toEqual({ 'data-gathering': DATA_WHEN_NO_CODE, 'web3-score': 'data', standard: 'data', search: 'data' })
  })

  it('tolerates the formatting of the statements it checks', () => {
    const spaced = MANIFEST_LOADER.replace("if (declaration.type === 'extension') return undefined", "if (declaration.type === 'extension')\n    return undefined;")
    expect(readHostingRule(spaced).fallback).toBe('page')
  })

  it('names the file when the function is gone', () => {
    expect(failureOf(() => readHostingRule('export function other () {}\n'))).toBe(
      'src/loader/manifest/integrations.ts: has no function `effectiveHosting`: the generator in scripts/sync/ has to learn the new shape'
    )
  })

  it('refuses a changed guard before the switch', () => {
    const extension = MANIFEST_LOADER.replace("return undefined", "return 'page'")
    expect(failureOf(() => readHostingRule(extension))).toContain("effectiveHosting no longer starts with `if (declaration.type === 'extension') return undefined`")
    const explicit = MANIFEST_LOADER.replace('return declaration.hosting', 'return normalize(declaration.hosting)')
    expect(failureOf(() => readHostingRule(explicit))).toContain('effectiveHosting no longer starts with `if (declaration.hosting !== undefined) return declaration.hosting`')
  })

  it('refuses a body that is more than the guards and the switch, or a switch on something else', () => {
    const extra = MANIFEST_LOADER.replace('  switch', '  audit(declaration)\n  switch')
    expect(failureOf(() => readHostingRule(extra))).toContain('effectiveHosting is no longer those two statements and a `switch (declaration.type)`')
    const other = MANIFEST_LOADER.replace('switch (declaration.type)', 'switch (declaration.kind)')
    expect(failureOf(() => readHostingRule(other))).toContain('effectiveHosting is no longer those two statements and a `switch (declaration.type)`')
    const after = MANIFEST_LOADER.replace('\n}\n', '\n  return undefined\n}\n')
    expect(failureOf(() => readHostingRule(after))).toContain('effectiveHosting is no longer those two statements and a `switch (declaration.type)`')
  })

  it('refuses a case that is not a string literal, and a branch that is not a single return of a literal', () => {
    const computed = MANIFEST_LOADER.replace("case 'tunnel':", 'case TUNNEL:')
    expect(failureOf(() => readHostingRule(computed))).toContain('effectiveHosting has a case that is not a string literal (TUNNEL)')
    const named = MANIFEST_LOADER.replace("return 'component'", 'return COMPONENT')
    expect(failureOf(() => readHostingRule(named))).toContain('effectiveHosting: the case "tunnel", "protocol" does not return a string literal (COMPONENT)')
    const two = MANIFEST_LOADER.replace("case 'tunnel': case 'protocol': return 'component'", "case 'tunnel': case 'protocol': log(); return 'component'")
    expect(failureOf(() => readHostingRule(two))).toContain('effectiveHosting: the case "tunnel", "protocol" is not a single `return`')
  })

  it('refuses a data-gathering choice that is no longer "data with no entry and no module, else page"', () => {
    const swapped = MANIFEST_LOADER.replace("? 'data' : 'page'", "? 'page' : 'data'")
    expect(failureOf(() => readHostingRule(swapped))).toContain('the data-gathering case is no longer')
    const condition = MANIFEST_LOADER.replace('declaration.entry === undefined && declaration.module === undefined', 'declaration.entry === undefined')
    expect(failureOf(() => readHostingRule(condition))).toContain('the data-gathering case is no longer')
  })

  it('refuses any other case that chooses by a condition, and a default that does not stand alone or is missing', () => {
    const tunnel = MANIFEST_LOADER.replace("case 'tunnel': case 'protocol': return 'component'", "case 'tunnel': return declaration.entry === undefined ? 'data' : 'page'")
    expect(failureOf(() => readHostingRule(tunnel))).toContain('only the data-gathering case may choose by a condition, not "tunnel"')
    const noDefault = MANIFEST_LOADER.replace("    default: return 'page'\n", '')
    expect(failureOf(() => readHostingRule(noDefault))).toContain('effectiveHosting has no `default`')
    const shared = MANIFEST_LOADER.replace("    default: return 'page'", "    case 'dashboard':\n    default: return 'page'")
    expect(failureOf(() => readHostingRule(shared))).toContain('`default` shares a branch with a case')
    const dangling = MANIFEST_LOADER.replace("    default: return 'page'", "    default: return 'page'\n    case 'search':")
    expect(failureOf(() => readHostingRule(dangling))).toContain('effectiveHosting ends with a case that has no body')
  })
})
