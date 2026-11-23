// The address a catalogue's `feed` and a Web3 Score provider's `address` may be, as the browser's manifest reader holds it (`address`, whose
// patterns the sync records), and what the install asks of a feed after that: only `ipfs://` and a content identifier is read, since a name, a
// key or a web address can be made to say something else tomorrow (`contentAddress`).
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { CompatEntry } from '../compat.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import type { EntryContext } from './context.ts'
import { httpsUrlRejection } from './https-url.ts'

type AddressRule = NonNullable<CompatEntry['addressRule']>

/** The content identifier in `ipfs://<cid>`, of either version, or undefined when the text is no such address. */
export function ipfsCid (value: string, rule: AddressRule): { cid: string, version: 0 | 1 } | undefined {
  if (!value.startsWith('ipfs://')) return undefined
  const cid = value.slice('ipfs://'.length)
  if (new RegExp(rule.cid).test(cid)) return { cid, version: 1 }
  return new RegExp(rule.cidV0).test(cid) ? { cid, version: 0 } : undefined
}

/** What is wrong with the address at `key` of the entry: not a string, or none of an ipfs:// address, an ENS name and an https: address. Nothing when it is absent (the shape check says whether it is required) or when the target records no such rule. */
export function addressRule (ec: EntryContext, key: string): Finding[] {
  const { addressRule: rule, httpsUrlRule: https, unsafeTextPattern: unsafe } = ec.ctx.target
  const value = ec.raw[key]
  if (rule === undefined || https === undefined || value === undefined) return []
  const field = `${ec.at}.${key}`
  if (typeof value !== 'string') return [problem(MANIFEST_PATH, words.mustBeString(field, value))]
  const named = value.length <= rule.maxEthName && new RegExp(rule.ethName).test(value)
  if (named || ipfsCid(value, rule) !== undefined || httpsUrlRejection(value, https.maxLength, unsafe) === undefined) return []
  return [problem(MANIFEST_PATH, words.addressRefused(field, value))]
}

/** A catalogue's `feed` is the address the manifest reader takes, and one the install reads: `ipfs://` and a content identifier, the browser's words for any other. */
export function feedRules (ec: EntryContext): Finding[] {
  const found = addressRule(ec, 'feed')
  const { addressRule: rule, feedRule: feed } = ec.ctx.target
  const value = ec.raw['feed']
  if (found.length > 0 || rule === undefined || feed === undefined || typeof value !== 'string' || ipfsCid(value, rule) !== undefined) return found
  return [problem(MANIFEST_PATH, words.feedNotContentAddressed(ec.at, value, feed.refusal))]
}
