// Whether the browser puts a resolver of a namespace below its own engine row: `isEngineFirstNamespace` of the browser's src/integrations/reserved.ts,
// whose three statements the sync checks against the recorded source, asking the public suffix package at the version the sync recorded.
import { parse } from 'tldts'

/** `*`, and a top-level domain the public suffix list marks as delegated by ICANN (the internet's DNS answers them). */
export function isEngineFirstNamespace (namespace: string): boolean {
  if (namespace === '*') return true
  if (typeof namespace !== 'string' || !namespace.startsWith('.')) return false
  return parse(`x${namespace}`).isIcann === true
}
