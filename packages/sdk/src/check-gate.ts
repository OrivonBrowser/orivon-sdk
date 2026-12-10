// What `pack` and `listing` ask before they write anything: the problems `check` finds in the project they were started in.
import type { Prepared } from './bundle/prepare.ts'
import { checkManifest } from './commands/check.ts'
import { findTarget, knownTargets, loadCompat } from './compat.ts'
import { problem } from './findings.ts'
import type { Finding } from './findings.ts'
import { MANIFEST_PATH, diskSite } from './site.ts'
import * as words from './words.ts'

/**
 * The problems `check` finds in the folder `prepared` holds, as the one line that says to run it, or none; a project that
 * names an Orivon the SDK holds no entry for is a problem of its own, as it is for `check`. Warnings and hints are not a gate.
 */
export async function checkGate (prepared: Prepared, command: string, entries = loadCompat()): Promise<Finding[]> {
  const { settings } = prepared.project
  const target = findTarget(entries, settings.orivon)
  if (target === undefined) return [problem(words.PROJECT_FILE, words.projectOrivon(settings.orivon ?? '', knownTargets(entries)))]
  const result = await checkManifest({ manifest: prepared.manifest, site: diskSite(prepared.siteDir), config: settings, built: prepared.site.maker !== undefined, entries, target, scoreHints: false })
  const count = result.findings.filter((finding) => finding.level === 'problem').length
  return count === 0 ? [] : [problem(MANIFEST_PATH, words.checkFirst(count, command))]
}
