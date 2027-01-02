// The manifest `build` writes into the site as `.well-known/orivon.json` and `start` serves: the one `composeManifest` makes of
// `orivon.json`, `package.json` and what detection found, as bytes, and the digest the build record keeps of what the files give it.
import { createHash } from 'node:crypto'
import type { Detection } from '../detect/types.ts'
import type { Finding } from '../findings.ts'
import { NO_DETECTION, composeManifest, manifestText } from '../manifest/compose.ts'
import type { PluginManifest } from '../manifest/compose.ts'
import { pluginsDigestText } from '../plugins/find.ts'
import type { Project } from '../project.ts'
import { waitsForGrant } from './visitor.ts'
import { programOf } from '../terminal/settings.ts'

export interface Source {
  /** The bytes of the manifest the site holds. */
  bytes: Buffer
  /** What the entry page is called. */
  entry: string
  /** Whether the site's code needs its permissions before it runs, so that its visitor page waits for them in Orivon. */
  waits: boolean
}

/** The manifest of `project`, or the problems that stop it; warnings come with it. */
export function sourceOf (project: Project, detected: Detection, plugins: readonly PluginManifest[] = []): { source?: Source, findings: Finding[] } {
  const { manifest, problems } = composeManifest(project, detected, plugins)
  if (problems.some((found) => found.level === 'problem')) return { findings: problems }
  return { source: { bytes: Buffer.from(manifestText(manifest), 'utf8'), entry: manifest.entry, waits: waitsForGrant(manifest.capabilities, detected) }, findings: problems }
}

/** The program the page runs, as orivon.json has it; empty for a site that runs none. */
const programText = (project: Project): string => JSON.stringify(programOf(project.settings)?.program) ?? ''

/**
 * The digest of the manifest `orivon.json` and `package.json` give, before detection adds to it, and of the project's plugins:
 * what the record holds, so a site built from files or a plugin that have changed since is told apart. Detection reads the
 * source, whose changes the output's digest shows.
 */
export function sourceDigest (project: Project): string {
  return `sha256:${createHash('sha256').update(manifestText(composeManifest(project, NO_DETECTION).manifest)).update(pluginsDigestText(project)).update(programText(project)).digest('hex')}`
}
