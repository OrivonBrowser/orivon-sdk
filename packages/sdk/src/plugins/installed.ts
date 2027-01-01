// Which of the packages a project lists say they are plugins, and the pages one of them brings: read from the disk alone, no
// module loaded, so that `project.ts` may ask while it reads the folder. `find.ts` loads what is found here.
import { readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { isFields } from '../findings.ts'
import type { Fields } from '../findings.ts'
import type { Project } from '../project.ts'
import { linuxPlugin } from '../linux/plugin.ts'

/** The lists of package.json a plugin may be named in. */
const LISTS = ['dependencies', 'devDependencies', 'optionalDependencies']

/** What of a project says which plugins it has. */
export type PluginsOf = Pick<Project, 'dir' | 'packageJson' | 'settings' | 'stateDir'>

/** A package that says it is a plugin: what is known before it is loaded. */
export interface InstalledPlugin {
  name: string
  version: string
  /** The package's folder. */
  dir: string
  /** What `orivon.plugin` of its package.json holds, as written. */
  module: unknown
  /** What `orivon.pages` of it holds, as written: `pluginPages`. */
  pages: unknown
  /** `orivon.runsProject` of it: the project is the program the plugin's pages run. */
  runsProject: boolean
  /** What `orivon.init` of it holds, as written: `init.ts`. */
  init: unknown
  /** What orivon.json writes for it: `false` leaves it out. */
  options: Readonly<Record<string, unknown>> | false
}

function packageAt (file: string): Fields | undefined {
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
    return isFields(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

/** The folder of the package `name` as Node finds it from `from`, by its package.json on the disk. */
function packageDir (name: string, from: string): { dir: string, manifest: Fields } | undefined {
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    const found = packageAt(join(dir, 'node_modules', ...name.split('/'), 'package.json'))
    if (found !== undefined) return { dir: join(dir, 'node_modules', ...name.split('/')), manifest: found }
    if (dirname(dir) === dir) return undefined
  }
}

/** The names `package.json` lists: each list in the order the file has them, the names of one sorted, a name once. */
export function listedNames (packageJson: Record<string, unknown> | null): string[] {
  const names = Object.entries(packageJson ?? {}).flatMap(([key, value]) => (LISTS.includes(key) && isFields(value) ? Object.keys(value).sort() : []))
  return [...new Set(names)].filter((name) => /^(?:@[^/]+\/)?[^/@.][^/]*$/.test(name))
}

/** Every listed package that says it is a plugin, with what orivon.json writes for it, then the display of a `linux` block. */
export function installedPlugins (project: PluginsOf): InstalledPlugin[] {
  const listed = listedNames(project.packageJson).flatMap((name) => {
    const found = packageDir(name, project.dir)
    const orivon = found?.manifest['orivon']
    if (found === undefined || !isFields(orivon) || orivon['plugin'] === undefined) return []
    const written = project.settings.plugins?.[name]
    return [{ name, version: String(found.manifest['version'] ?? ''), dir: found.dir, module: orivon['plugin'], pages: orivon['pages'], runsProject: orivon['runsProject'] === true, init: orivon['init'], options: written ?? {} }]
  })
  const linux = linuxPlugin(project)
  return linux === undefined ? listed : [...listed, linux]
}

/** What a project says of its own site, asked as a plugin's pages are looked for. */
export interface OwnSite {
  /** Whether orivon.json says what a project that a plugin runs is made from instead. */
  written: boolean
  /** Whether the project has a page or a framework of its own. */
  found: () => boolean
}

/** The pages a plugin brings, and the plugin. */
export interface PluginPages {
  dir: string
  name: string
  runsProject: boolean
  /** Where another plugin brings pages too: what the site is made of without this one. */
  other?: OtherPages
}

/** Another plugin's pages, by its name, or the project's own page or framework. */
export type OtherPages = { plugin: string } | 'own'

/** The folder of `plugin.pages`, where it is one below the package with an index page. */
function pagesIn (plugin: InstalledPlugin): string | undefined {
  if (plugin.options === false || typeof plugin.pages !== 'string') return undefined
  const folder = resolve(plugin.dir, plugin.pages)
  if (!folder.startsWith(resolve(plugin.dir) + sep)) return undefined
  try {
    return statSync(join(folder, 'index.html')).isFile() ? folder : undefined
  } catch {
    return undefined
  }
}

/**
 * The pages a plugin brings for a project: `orivon.pages` of the plugin's package.json, a folder below the package with an index
 * page. A plugin that runs the project itself is asked first, and a page or a framework of the project is then the program's; one
 * that only brings pages gives them to a project that has none. Of two alike the one listed first is taken.
 */
export function pluginPages (project: PluginsOf, own: OwnSite): PluginPages | undefined {
  const bring = installedPlugins(project).flatMap((plugin) => {
    const dir = pagesIn(plugin)
    return dir === undefined ? [] : [{ dir, name: plugin.name, runsProject: plugin.runsProject }]
  })
  const running = own.written ? [] : bring.filter((one) => one.runsProject)
  const plain = bring.filter((one) => !one.runsProject)
  const owned = plain.length > 0 && own.found()
  const [taken, next] = [...running, ...(owned ? [] : plain)]
  if (taken === undefined) return undefined
  const other: OtherPages | undefined = next !== undefined ? { plugin: next.name } : owned ? 'own' : undefined
  return { ...taken, ...(other === undefined ? {} : { other }) }
}
