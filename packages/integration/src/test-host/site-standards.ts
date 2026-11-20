// The standards a site defines in its own manifest, read as the browser reads them when it installs the site: a `standard` entry's module
// is a valid module of the code the entry declares. The same reading serves the host a test builds and the command line's `check`.
import type { Integration } from '@orivon/contracts'
import { createOfficialRegistry, validateModule } from '@orivon/standards'
import type { StandardModule } from '@orivon/standards'

export type StandardRead = { readonly module: StandardModule } | { readonly refusal: string }

/** The module in `bytes`, the file `path` of a `standard` entry that declares `code`: the module, or the browser's own words for why it refuses it. */
export function readStandardModule (path: string, code: string, bytes: Uint8Array): StandardRead {
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown
  } catch {
    parsed = undefined
  }
  const result = validateModule(parsed)
  if (!result.ok) return { refusal: `${path} is not a valid standard: ${result.errors[0] ?? 'it is not a module'}` }
  if (result.module.code !== code) return { refusal: `${path} defines ${result.module.code}, and the site declared ${code}.` }
  return { module: result.module }
}

export interface SiteStandards {
  /** The modules the browser would hold once it had installed the site. */
  readonly modules: StandardModule[]
  /** The `standard` entries whose module the browser refuses, each with its words. */
  readonly refusals: { readonly id: string, readonly refusal: string }[]
}

/**
 * The modules the `standard` entries of `integrations` ship, each file read through `read` (the bytes of a path as the manifest writes
 * it, or undefined when there is no such file). A code the browser holds already is left to it, and a file that is not there is left to
 * the checks of the manifest.
 */
export function siteStandards (integrations: readonly Integration[], read: (path: string) => Uint8Array | undefined): SiteStandards {
  const held = createOfficialRegistry()
  const found: SiteStandards = { modules: [], refusals: [] }
  for (const entry of integrations) {
    if (entry.type !== 'standard' || typeof entry.module !== 'string' || typeof entry.code !== 'string') continue
    const bytes = read(entry.module)
    if (bytes === undefined) continue
    const result = readStandardModule(entry.module, entry.code, bytes)
    if ('refusal' in result) found.refusals.push({ id: entry.id, refusal: result.refusal })
    else if (held.lookup(result.module.code) === null) found.modules.push(result.module)
  }
  return found
}
