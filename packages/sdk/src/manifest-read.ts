// `<site>/.well-known/orivon.json` as text, parsed with the position of a syntax error. Never throws.
import { isFields, problem } from './findings.ts'
import type { Fields, Finding } from './findings.ts'
import { locate } from './json-position.ts'
import { MANIFEST_PATH } from './site.ts'
import type { Site } from './site.ts'
import * as words from './words.ts'

export interface ManifestRead {
  manifest: unknown
  problems: Finding[]
}

/** The integrations a manifest lists, as written; none when it lists none, which is what a Web3site's manifest does. */
export function declaredIntegrations (manifest: Fields): unknown[] {
  return Array.isArray(manifest['integrations']) ? manifest['integrations'] : []
}

export function readManifest (site: Site, siteFolder: string): ManifestRead {
  const bytes = site.read(MANIFEST_PATH)
  if (bytes === undefined) return { manifest: undefined, problems: [problem(MANIFEST_PATH, words.manifestMissing(siteFolder, MANIFEST_PATH))] }
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return { manifest: undefined, problems: [problem(MANIFEST_PATH, words.manifestUnreadable('it is not UTF-8 text'))] }
  }
  let manifest: unknown
  try {
    manifest = JSON.parse(text)
  } catch (error) {
    const at = locate(text, error)
    return { manifest: undefined, problems: [problem(MANIFEST_PATH, words.manifestSyntax(at.line, at.column, at.reason))] }
  }
  if (!isFields(manifest)) return { manifest, problems: [problem(MANIFEST_PATH, words.manifestNotObject(manifest))] }
  return { manifest, problems: [] }
}
