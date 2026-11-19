// A path the manifest names must be a file of the site folder, written the way the browser reads a path.
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { MANIFEST_PATH, pathProblem } from '../site.ts'
import type { Site } from '../site.ts'
import * as words from '../words.ts'

/** The findings about one path `value` written at `field`: not a safe relative path, or not a file in the folder. */
export function pathFindings (site: Site, field: string, value: unknown): Finding[] {
  if (typeof value !== 'string') return [problem(MANIFEST_PATH, words.mustBeString(field, value))]
  const why = pathProblem(value)
  if (why === 'not-relative') return [problem(MANIFEST_PATH, words.pathNotRelative(field, value))]
  if (why === 'url') return [problem(MANIFEST_PATH, words.pathIsUrl(field, value))]
  if (why === 'unsafe') return [problem(MANIFEST_PATH, words.pathUnsafe(field, value))]
  return site.read(value) === undefined ? [problem(MANIFEST_PATH, words.notAFile(field, value))] : []
}
