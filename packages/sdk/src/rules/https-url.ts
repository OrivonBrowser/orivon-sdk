// An address the browser's manifest reader holds to its https rule (`httpsUrlRejection`, copied by the sync as a length and a statement list):
// a search entry's `url` and `suggest`, a data-gathering entry's `endpoint`. The reasons are tried in the browser's order.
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
