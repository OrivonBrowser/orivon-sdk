// Permission and support detection: reads a project's source and says which modules it uses, with which arguments, and which
// capabilities that needs.
import type { Project } from '../project.ts'
import type { Detection } from './types.ts'

/** What the source of `project` uses and needs. */
export function detect (project: Project): Promise<Detection> {
  throw new Error('detect: not built')
}
