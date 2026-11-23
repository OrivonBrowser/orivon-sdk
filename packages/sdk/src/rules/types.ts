// The rules that belong to one integration type: the namespaces of a name resolver, the codes of a type that
// provides codes, the schemes of a protocol or a link scheme, the kinds a tunnel carries, the module of a standard, the https addresses of a search or a data source and the address of a catalogue's feed or a score provider.
import { readStandardModule } from '@orivon/integration/test-host'
import { parseStandardCode } from '@orivon/standards'
import { isEngineFirstNamespace } from '../engine-first.ts'
import { problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import { definitionRule, kindOf } from './codes.ts'
import type { EntryContext } from './context.ts'
import { addressRule, feedRules } from './address.ts'
import { endpointOriginRule, httpsUrlRule, searchUrlRule } from './https-url.ts'
import { netRule } from './net.ts'

const NAMESPACE = /^(?:\.[a-z0-9-]{1,63}|\*)$/
const PROTOCOL_SCHEME = /^[a-z][a-z0-9]{0,30}$/
const LINK_SCHEME = /^[a-z][a-z0-9+.-]*$/
/** The kind of module whose codes each type provides, by what the contracts say of its `codes`. A code of kind `core` is the browser's own. */
const CODES_OF_KIND: Readonly<Record<string, string>> = {
  crypto: 'crypto',
  'address-list': 'crypto',
  'network-node': 'network-node',
  'name-resolution': 'name-resolution'
}

/** The strings of a list written at `key`, each with its position, or the findings that say it is not a list of distinct strings. */
function stringItems (ec: EntryContext, key: string): { items: { value: string, at: string }[], found: Finding[] } {
  const value = ec.raw[key]
  const field = `${ec.at}.${key}`
  if (value === undefined) return { items: [], found: [] }
  if (!Array.isArray(value)) return { items: [], found: [problem(MANIFEST_PATH, words.mustBeArray(field, value))] }
  if (value.length === 0) return { items: [], found: [problem(MANIFEST_PATH, words.mustNotBeEmpty(field))] }
  const items: { value: string, at: string }[] = []
  const found: Finding[] = []
  value.forEach((item: unknown, index) => {
    const at = `${field}[${String(index)}]`
    if (typeof item !== 'string') found.push(problem(MANIFEST_PATH, words.mustBeString(at, item)))
    else if (items.some((earlier) => earlier.value === item)) found.push(problem(MANIFEST_PATH, words.listRepeats(field, item)))
    else items.push({ value: item, at })
  })
  return { items, found }
}

/** What the install plan refuses of a namespace the reader took, and what it warns of: a name it cannot route, and a name the internet's DNS answers. */
function namespaceFindings (value: string, at: string, ec: EntryContext): Finding[] {
  const { reservedTopLevelDomains: reserved, reservedTwoLetterLabels: countries = [], namespaceLabelPattern: label } = ec.ctx.target
  if (value !== '*' && reserved.includes(value.slice(1))) return [problem(MANIFEST_PATH, words.namespaceReserved(at, value))]
  if (value !== '*' && countries.includes(value.slice(1))) return [problem(MANIFEST_PATH, words.namespaceCountry(at, value))]
  if (value !== '*' && label !== undefined && !new RegExp(label).test(value.slice(1))) return [problem(MANIFEST_PATH, words.namespaceUnroutable(at, value))]
  return ec.ctx.target.publicSuffixList !== undefined && isEngineFirstNamespace(value) ? [warning(MANIFEST_PATH, words.namespaceEngineFirst(at, value))] : []
}

export function namespacesRule (ec: EntryContext): Finding[] {
  const { items, found } = stringItems(ec, 'namespaces')
  for (const { value, at } of items) {
    if (!NAMESPACE.test(value)) found.push(problem(MANIFEST_PATH, words.namespaceGrammar(at, value)))
    else found.push(...namespaceFindings(value, at, ec))
  }
  return found
}

/** The codes of a type that provides codes are codes, defined, of the kind that type provides. */
export function codesRule (ec: EntryContext): Finding[] {
  const wanted = ec.type === undefined ? undefined : CODES_OF_KIND[ec.type]
  if (ec.type === undefined || wanted === undefined) return []
  const { items, found } = stringItems(ec, 'codes')
  for (const { value: code, at } of items) {
    if (parseStandardCode(code) === null) {
      found.push(problem(MANIFEST_PATH, words.notStandardCode(at, code)))
      continue
    }
    const kind = kindOf(code)
    if (kind === 'core') found.push(problem(MANIFEST_PATH, words.codeAnsweredByCore(at, code, ec.type)))
    else if (kind !== undefined && kind !== wanted) found.push(problem(MANIFEST_PATH, words.codeOfOtherKind(at, code, kind, ec.type)))
    else if (kind === undefined) found.push(...definitionRule(ec.ctx, at, code))
  }
  return found
}

export function schemesRule (ec: EntryContext): Finding[] {
  const protocol = ec.type === 'protocol'
  const { items, found } = stringItems(ec, 'schemes')
  const { reservedSchemes, reservedSchemePrefixes } = ec.ctx.target
  for (const { value: scheme, at } of items) {
    if (!(protocol ? PROTOCOL_SCHEME : LINK_SCHEME).test(scheme)) found.push(problem(MANIFEST_PATH, words.schemeGrammar(at, protocol ? words.SCHEME_RULE_PROTOCOL : words.SCHEME_RULE_LINK, scheme)))
    else if (reservedSchemes.includes(scheme) || reservedSchemePrefixes.some((prefix) => scheme.startsWith(prefix))) found.push(problem(MANIFEST_PATH, words.schemeReserved(at, scheme)))
  }
  return found
}

export function tunnelKindsRule (ec: EntryContext): Finding[] {
  const kinds = ec.raw['kinds']
  return Array.isArray(kinds) && !kinds.includes('tcp') ? [problem(MANIFEST_PATH, words.tunnelNeedsTcp(ec.at))] : []
}

/** A `standard` entry's module is a valid standard of the code the entry declares, which the browser's install refuses otherwise. */
export function standardModuleRule (ec: EntryContext): Finding[] {
  const { module, code } = ec.raw
  const bytes = typeof module === 'string' ? ec.ctx.site.read(module) : undefined
  if (typeof module !== 'string' || typeof code !== 'string' || bytes === undefined) return []
  const read = readStandardModule(module, code, bytes)
  return 'refusal' in read ? [problem(MANIFEST_PATH, words.standardModuleRefused(ec.at, read.refusal))] : []
}

/** The rules of the entry's own type. */
export function typeRules (ec: EntryContext): Finding[] {
  switch (ec.type) {
    case 'name-resolution': return [...namespacesRule(ec), ...codesRule(ec)]
    case 'crypto': case 'address-list': case 'network-node': return codesRule(ec)
    case 'protocol': return [...schemesRule(ec), ...netRule(ec)]
    case 'link-scheme': return schemesRule(ec)
    case 'tunnel': return tunnelKindsRule(ec)
    case 'standard': return standardModuleRule(ec)
    case 'search': return [...httpsUrlRule(ec, 'url'), ...searchUrlRule(ec), ...httpsUrlRule(ec, 'suggest')]
    case 'data-gathering': return [...httpsUrlRule(ec, 'endpoint'), ...endpointOriginRule(ec)]
    case 'catalogue': return feedRules(ec)
    case 'web3-score': return addressRule(ec, 'address')
    default: return []
  }
}
