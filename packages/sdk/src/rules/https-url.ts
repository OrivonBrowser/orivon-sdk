// An address the browser's manifest reader holds to its https rule (`httpsUrlRejection`, copied by the sync as a length and a statement list):
// a search entry's `url` and `suggest`, a data-gathering entry's `endpoint` and the manifest root's `support.issues`, and what the reader asks
// of two of them after the rule: a search `url` holds its placeholder once, and an `endpoint` that gathers `ipfs` or `bzz` records is a server alone.
// The reasons are tried in the browser's order, and a later rule reads an address only when the https rule accepts it, as the browser reads it.
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import type { EntryContext } from './context.ts'

/** Why `value` is no acceptable https: address, or undefined when it is. `unsafe` is the browser's pattern of characters a person cannot see, when the entry holds it. */
export function httpsUrlRejection (value: string, maxLength: number, unsafe: string | undefined): string | undefined {
  if (value.length === 0 || value.length > maxLength) return words.httpsUrlLength(maxLength)
  if ((unsafe !== undefined && new RegExp(unsafe).test(value)) || /\s/.test(value)) return words.HTTPS_URL_UNSAFE
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return words.HTTPS_URL_NOT_ABSOLUTE
  }
  if (url.protocol !== 'https:' || !value.startsWith('https://')) return words.HTTPS_URL_SCHEME
  if (url.username !== '' || url.password !== '') return words.HTTPS_URL_CREDENTIALS
  return undefined
}

/** What is wrong with the address at `key` of the entry; nothing when it is absent (the shape check says whether it is required) or when the target records no such rule. */
export function httpsUrlRule (ec: EntryContext, key: string): Finding[] {
  const rule = ec.ctx.target.httpsUrlRule
  const value = ec.raw[key]
  if (rule === undefined || value === undefined) return []
  const field = `${ec.at}.${key}`
  if (typeof value !== 'string') return [problem(MANIFEST_PATH, words.mustBeString(field, value))]
  const reason = httpsUrlRejection(value, rule.maxLength, ec.ctx.target.unsafeTextPattern)
  return reason === undefined ? [] : [problem(MANIFEST_PATH, words.httpsUrlRefused(field, reason, value))]
}

/** A search `url` carries the placeholder exactly once (`searchUrl`); the browser counts it after the https rule accepts the address. */
export function searchUrlRule (ec: EntryContext): Finding[] {
  const rule = ec.ctx.target.searchUrlRule
  const value = ec.raw['url']
  if (rule === undefined || typeof value !== 'string' || httpsUrlRule(ec, 'url').length > 0) return []
  return value.split(rule.placeholder).length === 2 ? [] : [problem(MANIFEST_PATH, words.searchUrlPlaceholder(ec.at, rule.placeholder, value))]
}

/** The `endpoint` of a data-gathering entry that gathers a record type whose sources are asked at paths of their own names a server alone, on the default port unless the server is on this computer. */
export function endpointOriginRule (ec: EntryContext): Finding[] {
  const rule = ec.ctx.target.endpointOriginRule
  const { endpoint, records } = ec.raw
  if (rule === undefined || typeof endpoint !== 'string' || !Array.isArray(records) || httpsUrlRule(ec, 'endpoint').length > 0 || !URL.canParse(endpoint)) return []
  if (!records.some((record: unknown) => typeof record === 'string' && rule.records.includes(record))) return []
  const { port, hostname } = new URL(endpoint)
  const origin = new RegExp(rule.pattern).test(endpoint) && !(port !== '' && !rule.localHosts.includes(hostname))
  return origin ? [] : [problem(MANIFEST_PATH, words.endpointNotOrigin(ec.at, endpoint))]
}
