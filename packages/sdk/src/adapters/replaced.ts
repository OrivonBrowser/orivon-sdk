// The imports a project's plugins replace (`plugins/find.ts`), as the plugin of a developer's bundler reads them: the module
// that takes a name's place where one file loads it, and the project's plugins found for a bundler the SDK does not run. An
// import is replaced in a page's code and in that of packages, never where it is written in the plugin's own package, and,
// with `since`, only where the version of the package installed for the importing file is that major version or a later one.
// The plugins' `build` runs in no bundler: the files it writes come with `orivon-sdk build` and `start`.
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { isFields } from '../findings.ts'
import { installedPlugins, loadPlugins, NO_PLUGINS } from '../plugins/find.ts'
import { saidLines } from '../plugins/said.ts'
import type { LoadedPlugins } from '../plugins/find.ts'
import type { PluginApp } from '../plugins/types.ts'
import { projectAt } from '../project.ts'
import type { Project } from '../project.ts'
import * as words from '../words.ts'

export interface Replaced {
  /** The names, none with no plugin that replaces one. */
  names: readonly string[]
  /** Whether a module of a plugin takes the place of `specifier` where `importer` loads it, whether or not that module is there yet. */
  replaces (specifier: string, importer: string | undefined): boolean
  /** The module that takes the place of `specifier` where `importer` loads it; undefined where the import stays. Throws where the module is not there. */
  fileOf (specifier: string, importer: string | undefined): string | undefined
  /** Whether `file` is a module a replacement meets: one of a replacing module's package, or of a package a plugin replaces. */
  meets (file: string): boolean
  /** The plugin that replaces `specifier`, and its module, for a bundler that cannot ask by importer. */
  rowOf (specifier: string): { plugin: string, file: string, since: number | undefined } | undefined
}

interface Row { plugin: string, file: string, since: number | undefined, own: readonly string[] }

const real = (path: string): string => {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

/** Whether `file` belongs to the package or folder `folder`: below it, and in no package installed there. */
const within = (folder: string, file: string): boolean =>
  file.startsWith(`${folder}${sep}`) && !file.slice(folder.length).split(sep).includes('node_modules')

/** The folder of the package `file` belongs to: the nearest one above it with a package.json. */
function packageOf (file: string): string | undefined {
  for (let dir = dirname(file); dirname(dir) !== dir; dir = dirname(dir)) {
    if (existsSync(join(dir, 'package.json'))) return dir
  }
  return undefined
}

/** The package's name in `specifier`, which may hold a path inside the package. */
const rootOf = (specifier: string): string => specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/')

/** The major version of the package `name` as Node finds it from `folder`, read off the disk. */
export function majorFrom (name: string, folder: string): number | undefined {
  for (let dir = folder; ; dir = dirname(dir)) {
    try {
      const found: unknown = JSON.parse(readFileSync(join(dir, 'node_modules', name, 'package.json'), 'utf8'))
      return isFields(found) ? Number.parseInt(String(found['version']), 10) : undefined
    } catch {
      if (dirname(dir) === dir) return undefined
    }
  }
}

/** The replaced imports of `loaded`, for a project in `project`. */
export function replacedOf (loaded: LoadedPlugins, project: string): Replaced {
  const rows = new Map<string, Row>()
  const app = real(project)
  for (const plugin of loaded.plugins) {
    for (const [name, given] of Object.entries(plugin.setup.imports ?? {})) {
      const { file, since } = typeof given === 'string' ? { file: given, since: undefined } : given
      // The plugin's package and the one its module is written in; the app's own package is neither.
      const own = [...(loaded.kept[name] ?? []), packageOf(file)].flatMap((dir) => (dir === undefined || real(dir) === app ? [] : [real(dir)]))
      rows.set(name, { plugin: plugin.name, file, since, own })
    }
  }
  /** The row that holds where `importer` loads `specifier`. */
  const rowFor = (specifier: string, importer: string | undefined): Row | undefined => {
    const row = rows.get(specifier)
    if (row === undefined || importer === undefined) return undefined
    const from = (importer.split('?')[0] as string)
    const at = real(from)
    if (at === real(row.file) || row.own.some((dir) => within(dir, at))) return undefined
    if (row.since !== undefined && !((majorFrom(rootOf(specifier), dirname(from)) ?? -1) >= row.since)) return undefined
    return row
  }
  return {
    names: [...rows.keys()],
    meets (file) {
      const at = real(file)
      const slashed = at.split(sep).join('/')
      return [...rows].some(([name, row]) => at === real(row.file) || row.own.some((dir) => within(dir, at)) || slashed.includes(`/node_modules/${rootOf(name)}/`))
    },
    rowOf (specifier) {
      const row = rows.get(specifier)
      return row === undefined ? undefined : { plugin: row.plugin, file: row.file, since: row.since }
    },
    replaces: (specifier, importer) => rowFor(specifier, importer) !== undefined,
    fileOf (specifier, importer) {
      const row = rowFor(specifier, importer)
      if (row === undefined) return undefined
      let there = false
      try {
        there = statSync(row.file).isFile()
      } catch {
        // Said below.
      }
      if (!there) throw new Error(`${row.plugin}: ${words.pluginNoFile(specifier, row.file)}`)
      return real(row.file)
    }
  }
}

export const NOTHING_REPLACED: Replaced = { names: [], meets: () => false, replaces: () => false, fileOf: () => undefined, rowOf: () => undefined }

/** Throws for a replaced name the shim answers itself (a Node built-in, `electron`, `better-sqlite3`), as the shim's own plugin does. */
export function refuseShimNames (replaced: Replaced, hasModule: (name: string) => boolean): Replaced {
  const taken = replaced.names.find((name) => name.startsWith('node:') || name === 'better-sqlite3' || hasModule(name))
  if (taken !== undefined) throw new Error(`${replaced.rowOf(taken)?.plugin ?? ''}: ${words.pluginShimName(taken)}`)
  return replaced
}

/** The folder of the project a bundler builds: `from` or the nearest above it that holds `orivon.json` or `package.json`. */
export function projectDirOf (from: string): string {
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    if (existsSync(join(dir, words.PROJECT_FILE)) || existsSync(join(dir, 'package.json'))) return dir
    if (dirname(dir) === dir) return resolve(from)
  }
}

/** The project of `dir` when it lists a plugin, or undefined: a project whose `orivon.json` does not read is said only where a plugin would be lost with it. */
function projectWithPlugins (dir: string): Project | undefined {
  const { project, findings } = projectAt(dir)
  if (project !== undefined) return installedPlugins(project).some((one) => one.options !== false) ? project : undefined
  let packageJson: unknown
  try {
    packageJson = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  } catch {
    return undefined
  }
  const bare = { dir, packageJson: isFields(packageJson) ? packageJson : null, settings: {} } as unknown as Project
  if (installedPlugins(bare).length === 0) return undefined
  throw new Error(findings.map(words.findingLine).join('\n'))
}

/** Whether the project at or above `from` lists a plugin: read from the disk, with no `setup` run. */
export const hasPlugins = (from: string): boolean => projectWithPlugins(projectDirOf(from)) !== undefined

/** What a command of the SDK that runs the bundler in its own process found already, by project folder, so a configuration's own plugin does not run `setup` again. */
const HANDED = Symbol.for('orivon-sdk.plugins-handed-over')
const handed = (): Map<string, LoadedPlugins> => ((globalThis as { [HANDED]?: Map<string, LoadedPlugins> })[HANDED] ??= new Map())

/** Gives `loaded` to the bundler plugins that build the project in `dir`, until the returned function is called. */
export function handOver (dir: string, loaded: LoadedPlugins): () => void {
  handed().set(real(dir), loaded)
  return () => { handed().delete(real(dir)) }
}

/**
 * The plugins of the project at or above `from`, for the plugin of a bundler: what a command handed over, else the answers of
 * each `setup` now. A plugin that fails stops the build with its sentence.
 */
export async function pluginsFor (from: string, mode: PluginApp['mode']): Promise<{ dir: string, loaded: LoadedPlugins }> {
  const dir = projectDirOf(from)
  const given = handed().get(real(dir))
  if (given !== undefined) return { dir, loaded: given }
  const project = projectWithPlugins(dir)
  if (project === undefined) return { dir, loaded: NO_PLUGINS }
  const said = saidLines()
  const loaded = await loadPlugins(project, { mode })
  const problems = loaded.findings.filter((finding) => finding.level === 'problem')
  if (problems.length > 0) throw new Error(problems.map(words.findingLine).join('\n'))
  for (const line of loaded.findings.map(words.findingLine)) if (!said.has(line)) console.warn(line)
  return { dir, loaded }
}

/** What the plugin of a bundler replaces in the project at or above `from`. */
export async function replacedFor (from: string, mode: PluginApp['mode']): Promise<Replaced> {
  const { dir, loaded } = await pluginsFor(from, mode)
  return loaded.plugins.length === 0 ? NOTHING_REPLACED : replacedOf(loaded, dir)
}
