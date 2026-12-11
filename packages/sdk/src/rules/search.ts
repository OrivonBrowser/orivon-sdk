// A search integration's `url` and `keyword`, as the browser's reader of integration types holds them. Against an Orivon that has a
// rule of its own for a search address (`searchUrlRejection`, whose length, placeholder and scheme grammar the sync records), the url is
// held to it and to nothing else: `https` or a scheme the grammar of a protocol's scheme allows and the browser does not keep, the query
// exactly once and never in the authority, no user name or password, a host. Against an older Orivon the url is an https: address that
// carries the placeholder once. The reasons are tried in the browser's order. The browser's list of the schemes it keeps holds more than the
// table records (the IANA permanent schemes, the system handlers it never launches): `check` refuses the reserved schemes and prefixes it has.
import { integrationLimit } from '../compat.ts'
import type { CompatEntry } from '../compat.ts'
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import type { EntryContext } from './context.ts'
import { httpsUrlRule } from './https-url.ts'

function kept (scheme: string, target: CompatEntry): boolean {
  const name = scheme.toLowerCase()
  return target.reservedSchemes.includes(name) || target.reservedSchemePrefixes.some((prefix) => name.startsWith(prefix))
}

/** Why `value` is no address a search can be made with under `rule`, or undefined when it is one. */
export function searchUrlRejection (value: string, rule: { placeholder: string, maxLength: number, scheme: string }, target: CompatEntry): string | undefined {
  const { placeholder, maxLength, scheme: grammar } = rule
  const unsafe = target.unsafeTextPattern
  if (value.length === 0 || value.length > maxLength) return words.httpsUrlLength(maxLength)
  if ((unsafe !== undefined && new RegExp(unsafe).test(value)) || /\s/.test(value)) return words.HTTPS_URL_UNSAFE
  const schemeEnd = value.indexOf('://')
  const scheme = schemeEnd === -1 ? '' : value.slice(0, schemeEnd)
  if (scheme !== 'https' && (!new RegExp(grammar).test(scheme) || kept(scheme, target))) return words.SEARCH_URL_SCHEME
  if (value.split(placeholder).length !== 2) return words.searchUrlOnce(placeholder)
  const authority = value.slice(schemeEnd + 3).split(/[/?#]/, 1)[0] ?? ''
  if (authority.includes(placeholder)) return words.SEARCH_URL_QUERY_IN_HOST
  if (authority.includes('@')) return words.HTTPS_URL_CREDENTIALS
  try {
    if (new URL(value.replace(placeholder, 'x')).hostname === '') return words.SEARCH_URL_NO_HOST
  } catch {
    return words.HTTPS_URL_NOT_ABSOLUTE
  }
  return undefined
}

/** What is wrong with a search entry's `url`; nothing when it is absent, which the shape check says is required. */
export function searchUrlRule (ec: EntryContext): Finding[] {
  const rule = ec.ctx.target.searchUrlRule
  const value = ec.raw['url']
  if (rule === undefined) return httpsUrlRule(ec, 'url')
  if (value === undefined) return []
  if (rule.maxLength === undefined || rule.scheme === undefined) {
    const https = httpsUrlRule(ec, 'url')
    if (https.length > 0 || typeof value !== 'string') return https
    return value.split(rule.placeholder).length === 2 ? [] : [problem(MANIFEST_PATH, words.searchUrlPlaceholder(ec.at, rule.placeholder, value))]
  }
  const field = `${ec.at}.url`
  if (typeof value !== 'string') return [problem(MANIFEST_PATH, words.mustBeString(field, value))]
  const reason = searchUrlRejection(value, { placeholder: rule.placeholder, maxLength: rule.maxLength, scheme: rule.scheme }, ec.ctx.target)
  return reason === undefined ? [] : [problem(MANIFEST_PATH, words.httpsUrlRefused(field, reason, value))]
}

/** A search entry's `keyword`: 1 to `keywordLength` characters of the contracts' grammar; the browser skips an entry whose keyword is not. */
export function searchKeywordRule (ec: EntryContext): Finding[] {
  const pattern = ec.ctx.target.searchUrlRule?.keyword
  const max = integrationLimit(ec.ctx.target, 'keywordLength')
  const value = ec.raw['keyword']
  if (pattern === undefined || max === undefined || value === undefined) return []
  if (typeof value === 'string' && value.length > 0 && value.length <= max && new RegExp(pattern).test(value)) return []
  return [problem(MANIFEST_PATH, words.searchKeywordGrammar(ec.at, max, value))]
}
