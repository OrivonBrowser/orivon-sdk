// Permission and support detection: reads a project's source, and the packages it imports, and says which modules it uses,
// with which arguments, and which capabilities that needs. The parser and the resolver are TypeScript's, loaded only when
// there is a file to read; what a file gave is kept in the project's state folder for the next run. A project whose routes
// or entry detection would have to run a file to know gets one warning that says so. An Electron app is read from its main
// process, preload and processes as well as its pages, and a module they load by a name the code computes is a warning. A script
// a page's code starts with `child_process.fork` is read as the page's own code is, and one that cannot be read is a warning (`fork-file.ts`). Its
// pages are read as the SDK bundles them, for Node: there a package's `browser` field swaps nothing. It also holds the
// permission its start waits for, whatever its code asks for (`boot-needs.ts`). An import a plugin of the SDK replaces is not
// followed: what the module in its place needs is what the plugin's `manifest` says. One the page's bundler does not replace
// (`adapters/replaced-line.ts`) is followed, and said.
import { readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { replacedOf } from '../adapters/replaced.ts'
import { unreachedInPages } from '../adapters/replaced-line.ts'
import { layoutOf } from '../electron/app.ts'
import { NO_PLUGINS } from '../plugins/find.ts'
import type { LoadedPlugins } from '../plugins/find.ts'
import type { Project } from '../project.ts'
import { shimRoot } from '../shim-location.ts'
import * as words from '../words.ts'
import { withBootNeeds } from './boot-needs.ts'
import { entriesOf } from './entries.ts'
import { siteRoots } from './fork-file.ts'
import { byPlace, permissionsOf } from './permissions.ts'
import { loadsIn } from './loads.ts'
import type { Detection, Use } from './types.ts'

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
 * whatever `detectPermissions` says; a warning about a capability orivon.json declares is left out. `plugins` are those loaded
 * for this run.
 */
export async function detect (project: Project, plugins: LoadedPlugins = NO_PLUGINS): Promise<Detection> {
  const { entries, unread } = entriesOf(project)
  if (entries.length === 0) {
    const warnings = unread === undefined ? [] : [{ kind: 'not-declared' as const, text: unread.text, file: unread.file, line: unread.line }]
    return withBootNeeds(project, { uses: [], rows: [], capabilities: {}, warnings })
  }
  const [{ crawl }, { projectResolver }, { builtinRule }] = await Promise.all([import('./crawl.ts'), import('./resolve.ts'), import('./builtins.ts')])
  const electron = project.settings.electron
  const pages = electron === undefined ? {} : { nodePages: join(project.dir, layoutOf(electron).folder) }
  const replaced = replacedOf(plugins, project.dir)
  const unreached = unreachedInPages(project, replaced)
  /** The places a page loads a replaced import that its bundler leaves as it is, by name: the first of each. */
  const asIs = new Map<string, { file: string, line: number }>()
  const followed = (specifier: string, importer: string, role: Use['role']): boolean => {
    if (!replaced.replaces(specifier, importer)) return false
    if (role !== 'page' || !unreached.has(specifier)) return true
    if (!asIs.has(specifier)) {
      const line = loadsIn(readFileSync(importer, 'utf8')).find((load) => load.specifier === specifier)?.line ?? 1
      asIs.set(specifier, { file: relative(project.dir, importer).split(sep).join('/'), line })
    }
    return false
  }
  const { uses, notes, computed, forks, unreadForks, forkScripts, worklet } = crawl(entries, { dir: project.dir, resolver: projectResolver(project.dir), builtins: builtinRule(shimOrNone()), cache: join(project.stateDir, CACHE_FOLDER), siteRoots: siteRoots(project), replaced: followed, ...pages })
  const found = permissionsOf(uses, { notes, declared: project.manifestSource.capabilities, forks })
  const unseen = [
    ...[...asIs].map(([name, place]) => ({ kind: 'not-declared' as const, text: (unreached.get(name) === 'line' ? words.replacedNeedsLine : words.replacedNotByTurbopack)(replaced.rowOf(name)?.plugin ?? '', name), ...place })),
    ...computed.map((place) => ({ kind: 'not-declared' as const, text: words.WARN_COMPUTED_MODULE, ...place })),
    ...unreadForks.map(({ file, line, path }) => ({ kind: 'not-declared' as const, text: words.warnForkScript(path), file, line }))
  ]
  return withBootNeeds(project, { uses, ...found, warnings: [...found.warnings, ...unseen].sort(byPlace), ...(forkScripts.length === 0 ? {} : { forks: forkScripts }), ...(worklet === undefined ? {} : { worklet }) })
}
