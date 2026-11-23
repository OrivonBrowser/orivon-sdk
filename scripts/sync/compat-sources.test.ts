import { describe, expect, it } from 'vitest'
import { DATA_WHEN_NO_CODE, readBundleEntries, readEngineFirstRule, readHostingRule, readHttpsUrlRule, readManifestBytes, readNamespaceLabelPattern, readReachClasses, readReservedNames, readRunnable, readTwoLetterLabels, readUnsafeTextPattern } from './compat-sources.ts'
import { ENGINE_RULE_SOURCE, HTTPS_URL_SOURCE, INSTALL_PLAN, ISO_CODES, ISO_LABELS, MANIFEST_LOADER, MANIFEST_PARSER, MAX_MANIFEST_BYTES, PROTOCOL_SOURCE, REACH_TABLES, RESERVED_NAMES, UNSAFE_PATTERN } from './orivon-fixture.ts'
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

describe('readReservedNames', () => {
  it('reads the domains with the suffixes of the home networks that have one label, the schemes and the prefixes, each sorted', () => {
    expect(readReservedNames(RESERVED_NAMES)).toEqual({
      topLevelDomains: ['alt', 'lan', 'local', 'orivon', 'test'],
      schemes: ['file', 'http', 'https'],
      schemePrefixes: ['chrome-', 'orivon']
    })
  })

  it('lists a name once however often the source repeats it', () => {
    const text = RESERVED_NAMES.replace("'test', 'alt', 'orivon',", "'test', 'alt', 'test', 'orivon', 'local',")
    expect(readReservedNames(text).topLevelDomains).toEqual(['alt', 'lan', 'local', 'orivon', 'test'])
  })

  it('names the file and the constant that is gone', () => {
    expect(failureOf(() => readReservedNames(RESERVED_NAMES.replace('const HOME_NETWORK_SUFFIXES', 'const HOME')))).toContain('has no `const HOME_NETWORK_SUFFIXES`')
    expect(failureOf(() => readReservedNames(RESERVED_NAMES.replace('const RESERVED_TOP_LEVEL_DOMAINS', 'const OTHER')))).toBe(
      'src/protocols/reserved-names.ts: has no `const RESERVED_TOP_LEVEL_DOMAINS`: the generator in scripts/sync/ has to learn the new shape'
    )
    expect(failureOf(() => readReservedNames(RESERVED_NAMES.replace('const RESERVED_SCHEMES', 'const OTHER')))).toContain('has no `const RESERVED_SCHEMES`')
    expect(failureOf(() => readReservedNames(RESERVED_NAMES.replace('const RESERVED_SCHEME_PREFIXES', 'const OTHER')))).toContain('has no `const RESERVED_SCHEME_PREFIXES`')
  })

  it('refuses a set that is no longer new Set of one array literal', () => {
    const list = RESERVED_NAMES.replace("new Set([\n  'test', 'alt', 'orivon',", "makeSet([\n  'test', 'alt', 'orivon',")
    expect(failureOf(() => readReservedNames(list))).toContain('RESERVED_TOP_LEVEL_DOMAINS is no longer `new Set([...])` of an array literal')
    const empty = RESERVED_NAMES.replace("new Set(['http', 'https', 'file'])", 'new Set()')
    expect(failureOf(() => readReservedNames(empty))).toContain('RESERVED_SCHEMES is no longer `new Set([...])` of an array literal (new Set())')
    const two = RESERVED_NAMES.replace("new Set(['http', 'https', 'file'])", "new Set(['http'], ['https'])")
    expect(failureOf(() => readReservedNames(two))).toContain('RESERVED_SCHEMES is no longer')
  })

  it('refuses a member that is not a string literal, and a spread of anything but the one-label suffixes', () => {
    const named = RESERVED_NAMES.replace("'alt',", 'ALT,')
    expect(failureOf(() => readReservedNames(named))).toContain('RESERVED_TOP_LEVEL_DOMAINS has a member that is neither a string literal nor `...HOME_NETWORK_SUFFIXES.filter((suffix) => !suffix.includes(\'.\'))` (ALT)')
    const all = RESERVED_NAMES.replace(".filter((suffix) => !suffix.includes('.'))", '')
    expect(failureOf(() => readReservedNames(all))).toContain('RESERVED_TOP_LEVEL_DOMAINS has a member that is neither')
    const spread = RESERVED_NAMES.replace("new Set(['http', 'https', 'file'])", "new Set([...OTHER])")
    expect(failureOf(() => readReservedNames(spread))).toContain('RESERVED_SCHEMES has a member that is neither a string literal (...OTHER)')
    const prefixes = RESERVED_NAMES.replace("['orivon', 'chrome-']", "['orivon', PREFIX]")
    expect(failureOf(() => readReservedNames(prefixes))).toContain('RESERVED_SCHEME_PREFIXES[1] is not made of literals (PREFIX)')
  })

  it('reads a prefix that is the name of a constant of the file holding a string literal, and refuses one that holds anything else', () => {
    const named = RESERVED_NAMES.replace("export const RESERVED_SCHEME_PREFIXES: readonly string[] = ['orivon', 'chrome-']", "export const LINK_SCHEME = 'orvint'\n\nexport const RESERVED_SCHEME_PREFIXES: readonly string[] = ['orivon', LINK_SCHEME, 'chrome-']")
    expect(readReservedNames(named).schemePrefixes).toEqual(['chrome-', 'orivon', 'orvint'])
    const computed = named.replace("export const LINK_SCHEME = 'orvint'", "export const LINK_SCHEME = pick('orvint')")
    expect(failureOf(() => readReservedNames(computed))).toContain('RESERVED_SCHEME_PREFIXES[1] is not made of literals (pick(\'orvint\'))')
    const number = named.replace("export const LINK_SCHEME = 'orvint'", 'export const LINK_SCHEME = 7')
    expect(failureOf(() => readReservedNames(number))).toContain('RESERVED_SCHEME_PREFIXES[1] is not a string literal (LINK_SCHEME)')
  })
})

describe('readTwoLetterLabels', () => {
  it('reads every list the set is built from: a words() text, a words() string, a spread of letters through a template, and a concat', () => {
    expect(readTwoLetterLabels(ISO_CODES)).toEqual(ISO_LABELS)
    expect(readTwoLetterLabels(ISO_CODES)).toEqual(expect.arrayContaining(['uk', 'xx', 'ad']))
  })

  it('lists a label once however often the source repeats it, and a label in the set but not in a list is not read', () => {
    expect(readTwoLetterLabels(ISO_CODES.replace("'uk eu'", "'uk eu ad'"))).toEqual(ISO_LABELS)
    expect(readTwoLetterLabels(ISO_CODES.replace('...RESERVED, ', ''))).toEqual(ISO_LABELS.filter((label) => label !== 'uk' && label !== 'eu'))
  })

  it('names the file and the constant that is gone, and a set that is no longer new Set of an array literal', () => {
    expect(failureOf(() => readTwoLetterLabels(ISO_CODES.replace('const ISO_3166_CODES', 'const CODES')))).toBe(
      'src/protocols/iso-3166-codes.ts: has no `const ISO_3166_CODES`: the generator in scripts/sync/ has to learn the new shape'
    )
    expect(failureOf(() => readTwoLetterLabels(ISO_CODES.replace('new Set([', 'makeSet([')))).toContain('ISO_3166_CODES is no longer `new Set([...])` of an array literal')
    expect(failureOf(() => readTwoLetterLabels(ISO_CODES.replace('new Set([...ASSIGNED, ...RESERVED, ...USER_ASSIGNED])', 'new Set()')))).toContain('is no longer `new Set([...])` of an array literal (new Set())')
  })

  it('stops on a list it is not built to read: a missing constant, a changed helper, a member that is no literal, another mapping, another method', () => {
    expect(failureOf(() => readTwoLetterLabels(ISO_CODES.replace('const RESERVED = ', 'const OTHER = ')))).toContain('has no `const RESERVED`')
    expect(failureOf(() => readTwoLetterLabels(ISO_CODES.replace('text.trim().split', 'text.split')))).toContain('`words` is no longer')
    expect(failureOf(() => readTwoLetterLabels(ISO_CODES.replace("['qm', 'qn']", "['qm', QN]")))).toContain("a list is built in a shape this reader does not know (['qm', QN])")
    expect(failureOf(() => readTwoLetterLabels(ISO_CODES.replace('`x${letter}`', 'letter.toUpperCase()')))).toContain('a list is mapped by something other than an arrow')
    expect(failureOf(() => readTwoLetterLabels(ISO_CODES.replace('.concat(', '.flatMap(')))).toContain('a list is built in a shape this reader does not know')
    expect(failureOf(() => readTwoLetterLabels(ISO_CODES.replace("words('uk eu')", '[...RESERVED]')))).toContain('RESERVED is defined in terms of itself')
  })

  it('refuses a label that is not two lower-case letters, and a set with none', () => {
    expect(failureOf(() => readTwoLetterLabels(ISO_CODES.replace("'uk eu'", "'uk EU'")))).toContain('ISO_3166_CODES holds "EU", which is no two-letter lower-case label')
    expect(failureOf(() => readTwoLetterLabels(ISO_CODES.replace("'uk eu'", "'uk eur'")))).toContain('holds "eur"')
    expect(failureOf(() => readTwoLetterLabels('export const ISO_3166_CODES = new Set([])\n'))).toContain('holds no label')
  })
})

describe('readManifestBytes', () => {
  it('works out the limit the way the parser does, with the bundle limit it imports given by the caller', () => {
    expect(readManifestBytes(MANIFEST_PARSER, 4096)).toBe(MAX_MANIFEST_BYTES)
    expect(readManifestBytes(MANIFEST_PARSER, 100)).toBe(98 * 64 + 16 * 1024)
  })

  it('reads a limit written as plain arithmetic, with separators, parentheses and either order', () => {
    expect(readManifestBytes('export const MAX_MANIFEST_BYTES = (1_000 + 24) * 2\n', 0)).toBe(2048)
    expect(readManifestBytes('const A = 3\nexport const MAX_MANIFEST_BYTES = A * (A - 1) as number\n', 0)).toBe(6)
  })

  it('stops, naming what it found, on a limit it cannot work out', () => {
    expect(failureOf(() => readManifestBytes('export const OTHER = 1\n', 0))).toContain('MAX_MANIFEST_BYTES needs `MAX_MANIFEST_BYTES`')
    expect(failureOf(() => readManifestBytes('export const MAX_MANIFEST_BYTES = size()\n', 0))).toContain('MAX_MANIFEST_BYTES is not arithmetic on number literals and constants (size())')
    expect(failureOf(() => readManifestBytes('export const MAX_MANIFEST_BYTES = 2 / 1\n', 0))).toContain('is not arithmetic')
    expect(failureOf(() => readManifestBytes('export const MAX_MANIFEST_BYTES = MISSING * 2\n', 0))).toContain('needs `MISSING`')
    expect(failureOf(() => readManifestBytes('const A = B\nconst B = A\nexport const MAX_MANIFEST_BYTES = A\n', 0))).toContain('is defined in terms of itself')
    expect(failureOf(() => readManifestBytes('export const MAX_MANIFEST_BYTES = 0\n', 0))).toContain('is 0, which is no byte count')
    expect(failureOf(() => readManifestBytes('export const MAX_MANIFEST_BYTES = 1.5\n', 0))).toContain('is no byte count')
  })
})

describe('readBundleEntries', () => {
  it('reads the number the synced browser file declares', () => {
    expect(readBundleEntries('export const MAX_BUNDLE_ENTRIES = 4096\n')).toBe(4096)
  })

  it('stops when the constant is gone or is not a number', () => {
    expect(failureOf(() => readBundleEntries('export const OTHER = 1\n'))).toContain('has no `const MAX_BUNDLE_ENTRIES`')
    expect(failureOf(() => readBundleEntries("export const MAX_BUNDLE_ENTRIES = 'many'\n"))).toContain('is not a number literal')
  })
})

describe('readReachClasses', () => {
  it('reads each type with its class, in the order the table lists them', () => {
    expect(readReachClasses(REACH_TABLES)).toEqual({ 'name-resolution': 'logic', tunnel: 'egress', extension: 'open', 'data-gathering': 'egress', protocol: 'egress' })
  })

  it('reads a table written with satisfies and as const', () => {
    expect(readReachClasses("export const REACH_CLASS_BY_TYPE = { a: 'open' } as const satisfies Record<string, string>\n")).toEqual({ a: 'open' })
  })

  it('stops, naming what it found, on a table it cannot read, and on a class that is none of the three', () => {
    expect(failureOf(() => readReachClasses('export const OTHER = 1\n'))).toContain('has no `const REACH_CLASS_BY_TYPE`')
    expect(failureOf(() => readReachClasses('export const REACH_CLASS_BY_TYPE = new Map()\n'))).toContain('REACH_CLASS_BY_TYPE is not an object literal')
    expect(failureOf(() => readReachClasses("export const REACH_CLASS_BY_TYPE = { ...OTHER }\n"))).toContain('has a member that is not `type: \'class\'`')
    expect(failureOf(() => readReachClasses("export const REACH_CLASS_BY_TYPE = { a: 'telepathic' }\n"))).toContain('REACH_CLASS_BY_TYPE.a is "telepathic", which is none of logic, egress, open')
  })
})

describe('readNamespaceLabelPattern and readUnsafeTextPattern', () => {
  it('read the pattern of the regular expression, as the source writes it', () => {
    expect(readNamespaceLabelPattern(PROTOCOL_SOURCE)).toBe('^[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$')
    expect(readUnsafeTextPattern(MANIFEST_PARSER)).toBe(UNSAFE_PATTERN)
  })

  it('stop when the constant is gone, is no regular expression, has flags, or a label pattern is not anchored', () => {
    expect(failureOf(() => readNamespaceLabelPattern('export const OTHER = 1\n'))).toContain('has no `const TOP_LEVEL_DOMAIN`')
    expect(failureOf(() => readNamespaceLabelPattern("export const TOP_LEVEL_DOMAIN = 'x'\n"))).toContain("TOP_LEVEL_DOMAIN is not a regular expression literal with no flags ('x')")
    expect(failureOf(() => readNamespaceLabelPattern('export const TOP_LEVEL_DOMAIN = /^[a-z]+$/i\n'))).toContain('not a regular expression literal with no flags')
    expect(failureOf(() => readNamespaceLabelPattern('export const TOP_LEVEL_DOMAIN = /[a-z]+$/\n'))).toContain('TOP_LEVEL_DOMAIN is not anchored at both ends')
    expect(failureOf(() => readUnsafeTextPattern('export const OTHER = 1\n'))).toContain('has no `const UNSAFE_TEXT_CHARS`')
  })
})

describe('readEngineFirstRule', () => {
  it('names the package the rule asks, once the function is the three statements the SDK reproduces', () => {
    expect(readEngineFirstRule(ENGINE_RULE_SOURCE)).toEqual({ package: 'tldts' })
  })

  it('stops when the function changes a statement, adds one, is gone, or `parse` comes from two places or none', () => {
    expect(failureOf(() => readEngineFirstRule(ENGINE_RULE_SOURCE.replace("!namespace.startsWith('.')", "!namespace.startsWith('x')")))).toContain('isEngineFirstNamespace is no longer')
    expect(failureOf(() => readEngineFirstRule(ENGINE_RULE_SOURCE.replace('  if (namespace === OTHER_NAMES_KEY) return true\n', '  if (namespace === OTHER_NAMES_KEY) return true\n  if (namespace === \'.box\') return false\n')))).toContain('isEngineFirstNamespace is no longer')
    expect(failureOf(() => readEngineFirstRule(ENGINE_RULE_SOURCE.replace('isEngineFirstNamespace', 'isEngineNamespace')))).toContain('has no function `isEngineFirstNamespace`')
    expect(failureOf(() => readEngineFirstRule(ENGINE_RULE_SOURCE.replace("import { parse } from 'tldts'\n", "import { parse } from 'tldts'\nimport { parse } from 'psl'\n")))).toContain('no longer imports `parse` from exactly one package')
    expect(failureOf(() => readEngineFirstRule(ENGINE_RULE_SOURCE.replace("import { parse } from 'tldts'\n", '')))).toContain('no longer imports `parse` from exactly one package')
  })
})

describe('readHttpsUrlRule', () => {
  it('names the longest address, once the function is the statements the SDK reproduces', () => {
    expect(readHttpsUrlRule(HTTPS_URL_SOURCE)).toEqual({ maxLength: 2048 })
    expect(readHttpsUrlRule(HTTPS_URL_SOURCE.replace('= 2048', '= 100'))).toEqual({ maxLength: 100 })
  })

  it('stops when the function changes a statement, adds one or is gone, or the constants or the import it relies on move', () => {
    expect(failureOf(() => readHttpsUrlRule(HTTPS_URL_SOURCE.replace("url.protocol !== 'https:'", "url.protocol !== 'http:'")))).toContain('httpsUrlRejection is no longer')
    expect(failureOf(() => readHttpsUrlRule(HTTPS_URL_SOURCE.replace("  return null\n}", "  if (url.port !== '') return 'must not name a port'\n  return null\n}")))).toContain('httpsUrlRejection is no longer')
    expect(failureOf(() => readHttpsUrlRule(HTTPS_URL_SOURCE.replace('httpsUrlRejection', 'urlRejection')))).toContain('has no function `httpsUrlRejection`')
    expect(failureOf(() => readHttpsUrlRule(HTTPS_URL_SOURCE.replace('{ UNSAFE_TEXT_CHARS }', '{ OTHER }')))).toContain('no longer imports `UNSAFE_TEXT_CHARS` from `./manifest.js`')
    expect(failureOf(() => readHttpsUrlRule(HTTPS_URL_SOURCE.replace('const MAX_ISSUES_LENGTH = 2048\n', '')))).toContain('has no `const MAX_ISSUES_LENGTH`')
    expect(failureOf(() => readHttpsUrlRule(HTTPS_URL_SOURCE.replace('= 2048', "= 'long'")))).toContain('MAX_ISSUES_LENGTH is "long", which is no length')
  })
})
