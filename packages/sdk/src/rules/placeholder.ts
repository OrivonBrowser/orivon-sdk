// An address of a data member that is a placeholder, as a template writes it until the developer sets their own: a host that names no real one.
// A warning, never a problem: the browser accepts it, and a template must pass `check` as it is written.
import { isPlaceholderHost } from '../git-address.ts'
import { warning } from '../findings.ts'
import type { Fields, Finding } from '../findings.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import type { EntryContext } from './context.ts'

/** The members, by type, that hold an address a developer sets to their own server. */
const ADDRESS_MEMBERS: Readonly<Record<string, readonly string[]>> = {
  search: ['url', 'suggest'],
  'data-gathering': ['endpoint'],
  'web3-score': ['address']
}

/** A warning for each address of the integration `raw` (written at `at`) whose host is a placeholder. */
export function entryPlaceholders (raw: Fields, at: string): Finding[] {
  const type = raw['type']
  const found: Finding[] = []
  for (const key of typeof type === 'string' ? ADDRESS_MEMBERS[type] ?? [] : []) {
    const value = raw[key]
    if (typeof value === 'string' && URL.canParse(value) && isPlaceholderHost(new URL(value).hostname)) found.push(warning(MANIFEST_PATH, words.placeholderAddress(`${at}.${key}`, value, words.PLACEHOLDER_USE[key] ?? 'your own')))
  }
  return found
}

export const placeholderRule = (ec: EntryContext): Finding[] => entryPlaceholders(ec.raw, ec.at)

/** The warnings of every integration of a manifest, for the command that writes one. */
export function manifestPlaceholders (manifest: Fields): Finding[] {
  const declared: unknown[] = Array.isArray(manifest['integrations']) ? manifest['integrations'] : []
  return declared.flatMap((raw, index) => (typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? entryPlaceholders(raw as Fields, `integrations[${String(index)}]`) : []))
}
