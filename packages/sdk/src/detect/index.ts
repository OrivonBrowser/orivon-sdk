// Permission and support detection: reads a project's source, and the packages it imports, and says which modules it uses,
// with which arguments, and which capabilities that needs. The parser and the resolver are TypeScript's, loaded only when
// there is a file to read; what a file gave is kept in the project's state folder for the next run. A project on a
// framework whose entries detection does not read gets one warning that says so. An Electron app is read from its main
// process, preload and processes as well as its pages, and a module they load by a name the code computes is a warning. Its
// pages are read as the SDK bundles them, for Node: there a package's `browser` field swaps nothing. It also holds the
// permission its start waits for, whatever its code asks for (`boot-needs.ts`).
import { join } from 'node:path'
import { layoutOf } from '../electron/app.ts'
import type { Project } from '../project.ts'
import { shimRoot } from '../shim-location.ts'
import * as words from '../words.ts'
import { withBootNeeds } from './boot-needs.ts'
import { entriesOf } from './entries.ts'
import { byPlace, permissionsOf } from './permissions.ts'
import type { Detection } from './types.ts'

/** The folder, in the project's state folder, that detection keeps its cache in. */
const CACHE_FOLDER = 'cache'

/** The shim's folder, or none when no shim is found: the built-ins' names then stay the built-ins. */
function shimOrNone (): string | undefined {
  try {
    return shimRoot()
  } catch {
    return undefined
  }
}

/**
 * What the source of `project` uses and needs: the same answer, in the same order, for the same files. It reads the source
 * whatever `detectPermissions` says; a warning about a capability orivon.json declares is left out.
 */
export async function detect (project: Project): Promise<Detection> {
  const { entries, unread } = entriesOf(project)
  if (entries.length === 0) {
    const warnings = unread === undefined ? [] : [{ kind: 'not-declared' as const, text: words.detectionReadNothing(unread.name), file: unread.file, line: unread.line }]
    return withBootNeeds(project, { uses: [], rows: [], capabilities: {}, warnings })
  }
  const [{ crawl }, { projectResolver }, { builtinRule }] = await Promise.all([import('./crawl.ts'), import('./resolve.ts'), import('./builtins.ts')])
  const electron = project.settings.electron
  const pages = electron === undefined ? {} : { nodePages: join(project.dir, layoutOf(electron).folder) }
  const { uses, notes, computed } = crawl(entries, { dir: project.dir, resolver: projectResolver(project.dir), builtins: builtinRule(shimOrNone()), cache: join(project.stateDir, CACHE_FOLDER), ...pages })
  const found = permissionsOf(uses, { notes, declared: project.manifestSource.capabilities })
  const unseen = computed.map((place) => ({ kind: 'not-declared' as const, text: words.WARN_COMPUTED_MODULE, ...place }))
  return withBootNeeds(project, { uses, ...found, warnings: [...found.warnings, ...unseen].sort(byPlace) })
}
