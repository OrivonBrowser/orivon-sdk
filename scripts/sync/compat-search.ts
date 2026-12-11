// The rule a search integration's `url` is held to: `searchUrlRejection` in the browser's reader of integration types, which the
// person's own engines are held to as well. The address carries the placeholder exactly once and never in its authority, has no user
// name or password, names a host, is at most a length long, and its scheme is `https` or one the grammar of a protocol's scheme allows
// and the browser does not keep for itself. The statements are compared with the ones the SDK reproduces, with the placeholder, the
// length and the scheme grammar read out, so a value that changes flows to the SDK and a statement that changes stops the sync. The
// reader of `keyword`, whose grammar is the contracts' `SEARCH_KEYWORD_PATTERN`, is held to the statements the SDK reproduces too.
import ts from 'typescript'
import { constNumber, importsFrom } from './compat-data-rules.ts'
import { functionStatements, readerOf, readersOf, sameStatements } from './compat-manifest-rules.ts'
import { INTEGRATION_TYPES_SOURCE, PROTOCOL_SOURCE, regexPattern } from './compat-sources.ts'
import type { SourceText } from './compat-contracts.ts'
import { fail, normalized, parseSource } from './ts-source.ts'

export interface SearchUrlRule {
  /** What stands for the query, exactly once and never in the address's authority. */
  placeholder: string
  /** The most characters the address may have. */
  maxLength: number
  /** The grammar a scheme other than `https` must match (`SCHEME`), before the browser asks whether it keeps that scheme for itself. */
  scheme: string
  /** The grammar of a `keyword` (`SEARCH_KEYWORD_PATTERN` in the contracts), whose length `INTEGRATION_LIMITS.keywordLength` bounds. */
  keyword: string
}

const SEARCH_READER = "(raw, path) => compact({ url: searchUrl(raw, path), suggest: httpsUrl(raw, path, 'suggest'), keyword: searchKeyword(raw, path), mode: searchMode(raw, path) })"

const SEARCH_URL = [
  "const value = present(raw, 'url')",
  'if (value === undefined) reject(`${path}.url is required`)',
  "if (typeof value !== 'string') reject(`${path}.url must be a string, got ${describeValue(value)}`)",
  'const problem = searchUrlRejection(value)',
  'if (problem !== null) reject(`${path}.url ${problem}: ${describeValue(value)}`)',
  'return value'
] as const

const SEARCH_KEYWORD = [
  "const value = present(raw, 'keyword')",
  'if (value === undefined) return undefined',
  "if (typeof value !== 'string' || value.length === 0 || value.length > INTEGRATION_LIMITS.keywordLength || !SEARCH_KEYWORD_PATTERN.test(value)) { skip(`${path}.keyword must be 1-${String(INTEGRATION_LIMITS.keywordLength)} letters, digits, dots, underscores or hyphens, got ${describeValue(value)}`) }",
  'return value'
] as const

/** The statements of `searchUrlRejection`, with `placeholder` where the browser writes its placeholder. */
function rejectionStatements (placeholder: string): string[] {
  return [
    'if (value.length === 0 || value.length > MAX_SEARCH_URL) return `must be 1 to ${String(MAX_SEARCH_URL)} characters`',
    String.raw`if (UNSAFE_TEXT_CHARS.test(value) || /\s/.test(value)) return 'must not contain whitespace or an unsafe character (a control code, bidi override or zero-width character)'`,
    "const schemeEnd = value.indexOf('://')",
    "const scheme = schemeEnd === -1 ? '' : value.slice(0, schemeEnd)",
    "if (scheme !== 'https' && (!SCHEME.test(scheme) || isFixedReservedScheme(scheme))) return 'must start with https:// or with the lower-case scheme of an address Orivon opens, which is not one the browser keeps for itself'",
    `if (value.split('${placeholder}').length !== 2) return 'must carry the query exactly once, as ${placeholder}'`,
    "const authority = value.slice(schemeEnd + 3).split(/[/?#]/, 1)[0] ?? ''",
    `if (authority.includes('${placeholder}')) return 'must not carry the query in the host: a typed search must never choose which server is contacted'`,
    "if (authority.includes('@')) return 'must not carry a user name or password'",
    `try { if (new URL(value.replace('${placeholder}', 'x')).hostname === '') return 'must name a host' } catch { return 'is not an absolute URL' }`,
    'return null'
  ]
}

/** `SEARCH_KEYWORD_PATTERN` as the contracts file that declares it writes it. */
function keywordPattern (contracts: readonly SourceText[]): string {
  const file = contracts.find((candidate) => /\bconst SEARCH_KEYWORD_PATTERN\b/.test(candidate.text))
  return file === undefined ? fail('packages/contracts/src', 'no contracts file declares `const SEARCH_KEYWORD_PATTERN`') : regexPattern(file.text, file.path, 'SEARCH_KEYWORD_PATTERN')
}

const PLACEHOLDER = /^if \(value\.split\('([^']+)'\)\.length !== 2\)/

/**
 * What a search `url` is held to, after checking that the `search` reader reads `url` with `searchUrl`, that `searchUrl` refuses what
 * `searchUrlRejection` refuses, that `searchUrlRejection` is the statements the SDK reproduces and that `keyword` is read as the SDK reads it.
 */
export function readSearchUrlRule (typesText: string, protocolText: string, contracts: readonly SourceText[]): SearchUrlRule {
  const source = parseSource(typesText, INTEGRATION_TYPES_SOURCE)
  const reader = readerOf(readersOf(source), 'search')
  if (normalized(reader, source) !== SEARCH_READER) return fail(INTEGRATION_TYPES_SOURCE, `the reader of "search" is no longer \`${SEARCH_READER}\``)
  sameStatements(INTEGRATION_TYPES_SOURCE, 'searchUrl', source, functionStatements(source, INTEGRATION_TYPES_SOURCE, 'searchUrl'), SEARCH_URL)
  sameStatements(INTEGRATION_TYPES_SOURCE, 'searchKeyword', source, functionStatements(source, INTEGRATION_TYPES_SOURCE, 'searchKeyword'), SEARCH_KEYWORD)
  const statements = functionStatements(source, INTEGRATION_TYPES_SOURCE, 'searchUrlRejection')
  const counted = statements[5] === undefined ? undefined : PLACEHOLDER.exec(normalized(statements[5] as ts.Statement, source))?.[1]
  sameStatements(INTEGRATION_TYPES_SOURCE, 'searchUrlRejection', source, statements, rejectionStatements(counted ?? '%s'))
  if (!importsFrom(source, '../../protocols/protocol.js', 'SCHEME')) fail(INTEGRATION_TYPES_SOURCE, 'no longer imports `SCHEME` from `../../protocols/protocol.js`')
  if (!importsFrom(source, '../../protocols/reserved-names.js', 'isFixedReservedScheme')) fail(INTEGRATION_TYPES_SOURCE, 'no longer imports `isFixedReservedScheme` from `../../protocols/reserved-names.js`')
  return {
    placeholder: counted ?? '%s',
    maxLength: constNumber(source, INTEGRATION_TYPES_SOURCE, 'MAX_SEARCH_URL'),
    scheme: regexPattern(protocolText, PROTOCOL_SOURCE, 'SCHEME'),
    keyword: keywordPattern(contracts)
  }
}
