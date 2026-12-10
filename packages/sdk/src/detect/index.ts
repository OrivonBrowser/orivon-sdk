// Permission and support detection: reads a project's source and says which modules it uses, with which arguments, and which
// capabilities that needs. The parser and the resolver are TypeScript's, loaded only when there is a file to read. A project
// on a framework whose entries detection does not read gets one warning that says so.
import { isFields } from '../findings.ts'
import type { Project } from '../project.ts'
import * as words from '../words.ts'
import { entriesOf } from './entries.ts'
import { permissionsOf } from './permissions.ts'
import type { Detection } from './types.ts'

const DEPENDENCY_LISTS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']

/** The names of the packages `package.json` lists. */
function dependenciesOf (packageJson: Record<string, unknown> | null): Set<string> {
  return new Set(DEPENDENCY_LISTS.flatMap((list) => {
    const found = packageJson?.[list]
    return isFields(found) ? Object.keys(found) : []
  }))
}

/**
 * What the source of `project` uses and needs: the same answer, in the same order, for the same files. It reads the source
 * whatever `detectPermissions` says; a warning about a capability orivon.json declares is left out.
 */
export async function detect (project: Project): Promise<Detection> {
  const { entries, unread } = entriesOf(project)
  if (entries.length === 0) {
    const warnings = unread === undefined ? [] : [{ kind: 'not-declared' as const, text: words.detectionReadNothing(unread.name), file: unread.file, line: unread.line }]
    return { uses: [], rows: [], capabilities: {}, warnings }
  }
  const [{ crawl }, { projectResolver }] = await Promise.all([import('./crawl.ts'), import('./resolve.ts')])
  const { uses, notes } = crawl(entries, { dir: project.dir, resolver: projectResolver(project.dir), packages: dependenciesOf(project.packageJson) })
  return { uses, ...permissionsOf(uses, { notes, declared: project.manifestSource.capabilities }) }
}
