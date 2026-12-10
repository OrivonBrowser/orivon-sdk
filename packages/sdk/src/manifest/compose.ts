// The manifest a project serves: the manifest keys of `orivon.json`, `id`, `name` and `version` from the file or else from
// `package.json`, and the capabilities that detection found.
import type { Manifest } from '@orivon/contracts'
import type { Detection } from '../detect/types.ts'
import type { Finding } from '../findings.ts'
import type { Project } from '../project.ts'

/**
 * The manifest of `project` and what is wrong with it. Capabilities: objects deep-merge, and at a leaf (an array or a scalar) the
 * file's value replaces the detected one; a detected use that the file's value does not cover is a warning that names its `file:line`.
 */
export function composeManifest (project: Project, detected: Detection): { manifest: Manifest, problems: Finding[] } {
  throw new Error('composeManifest: not built')
}
