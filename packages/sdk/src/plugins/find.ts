// Which plugins a project has and what each answers to `setup`. Only the packages the project's own package.json lists are
// looked at, each found on the disk as Node finds a package from the project's folder. With no plugin nothing is read beyond
// that file and the listed packages' own, and nothing is written.
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmdirSync, statSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { LIMITS } from 'orivon-contracts'
import { isFields, problem, warning } from '../findings.ts'
import type { Fields, Finding } from '../findings.ts'
import type { BundleExtras } from '../bundle/own-bundler.ts'
import type { Project } from '../project.ts'
import { APP_PATH } from '../electron/app.ts'
import type { PluginManifest } from '../manifest/compose.ts'
import { PLUGINS_FOLDER } from '../site.ts'
import { shimModules } from '../adapters/shim-modules.ts'
import { shimRoot } from '../shim-location.ts'
import * as words from '../words.ts'
import { setupOf } from './answer.ts'
import { inPlugin } from './guard.ts'
import { markSaid } from './said.ts'
import { moduleStamp, packageHash } from './package-hash.ts'
import { PLUGIN_API } from './types.ts'
import type { PluginApp, PluginSetup, PluginSource, Replacement } from './types.ts'

/** The folder of the state folder that holds each plugin's scratch. */
export const SCRATCH_FOLDER = 'plugins'
/** The folder the app's source tree has while a site that is no Electron app runs. */
const SITE_APP_PATH = '/orivon/app'
/** The lists of package.json a plugin may be named in. */
const LISTS = ['dependencies', 'devDependencies', 'optionalDependencies']

/** A package that says it is a plugin: what is known before it is loaded. */
export interface InstalledPlugin {
  name: string
  version: string
  /** The package's folder. */
  dir: string
  /** What `orivon.plugin` of its package.json holds, as written. */
  module: unknown
  /** What orivon.json writes for it: `false` leaves it out. */
  options: Readonly<Record<string, unknown>> | false
}

export interface LoadedPlugin extends InstalledPlugin { setup: PluginSetup }

export interface LoadedPlugins {
  /** The plugins that answered `setup`, in the order they were found. */
  plugins: LoadedPlugin[]
  findings: Finding[]
  /** The imports every plugin replaces, by name. */
  replace: Record<string, string | Replacement>
  deferAddons: string[]
  /** By replaced name, the folders whose files keep the import: the replacing plugin's package and its scratch. */
  kept: Record<string, string[]>
  /** The files the running app may name with `require.resolve`, from the project's folder. */
  sources: string[]
  /** For a project with a `server`: the module that starts it, and the plugin that answered it. */
  server?: { plugin: string, module: string }
  /** The files of the project a plugin read with `sources()`, from its folder: an edit of one may change an answer. */
  read (): string[]
  mode: PluginApp['mode']
}

export const NO_PLUGINS: LoadedPlugins = { plugins: [], findings: [], replace: {}, deferAddons: [], kept: {}, sources: [], read: () => [], mode: 'check' }

/** A package's scratch folder in the project's state folder. */
export const scratchOf = (project: Project, name: string): string => join(project.stateDir, SCRATCH_FOLDER, ...name.split('/'))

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

/** Every listed package that says it is a plugin, with what orivon.json writes for it. */
export function installedPlugins (project: Project): InstalledPlugin[] {
  return listedNames(project.packageJson).flatMap((name) => {
    const found = packageDir(name, project.dir)
    const orivon = found?.manifest['orivon']
    if (found === undefined || !isFields(orivon) || orivon['plugin'] === undefined) return []
    const written = project.settings.plugins?.[name]
    return [{ name, version: String(found.manifest['version'] ?? ''), dir: found.dir, module: orivon['plugin'], options: written ?? {} }]
  })
}

/** The module a plugin's package.json names, or undefined where it is none below the package. */
function moduleOf (plugin: InstalledPlugin): string | undefined {
  if (typeof plugin.module !== 'string') return undefined
  const file = resolve(plugin.dir, plugin.module)
  if (!file.startsWith(resolve(plugin.dir) + sep)) return undefined
  try {
    return statSync(file).isFile() ? file : undefined
  } catch {
    return undefined
  }
}

/**
 * What tells one set of plugins from another: each name, version, options and the bytes of its module. Empty for a project
 * with none, so what counts it is as it was.
 */
export function pluginsDigestText (project: Project): string {
  return installedPlugins(project).filter((plugin) => plugin.options !== false).map((plugin) => {
    return `${JSON.stringify([plugin.name, plugin.version, plugin.options, packageHash(plugin.dir)])}\n`
  }).join('')
}

/** A package's scratch folder, made where it is not there yet. */
export function ensureScratch (project: Project, name: string): string {
  const dir = scratchOf(project, name)
  mkdirSync(dir, { recursive: true })
  return dir
}

const limits = (): Record<string, number> => Object.fromEntries(Object.entries(LIMITS as Readonly<Record<string, unknown>>).filter((entry): entry is [string, number] => typeof entry[1] === 'number'))

/** A function that answers once, whatever it is asked. */
function once<T> (make: () => T): () => T {
  let made: { value: T } | undefined
  return () => (made ??= { value: make() }).value
}

type App = Omit<PluginApp, 'options' | 'address' | 'scratch'>

/** The imports the shim has modules for, which no plugin replaces; none where no shim is found, which the bundler says itself. */
function shimNames (env: NodeJS.ProcessEnv): readonly string[] {
  try {
    return shimModules(shimRoot(env)).specifiers
  } catch {
    return []
  }
}

async function loaded (project: Project, plugin: InstalledPlugin, app: App, env: NodeJS.ProcessEnv): Promise<{ setup?: PluginSetup, why?: string, unknown: string[] }> {
  const file = moduleOf(plugin)
  if (file === undefined) return { why: words.pluginNoModule(plugin.module), unknown: [] }
  try {
    const module = await inPlugin(plugin.name, async () => await import(`${pathToFileURL(file).href}?${moduleStamp(file)}`) as { default?: unknown })
    const made = module.default
    if (!isFields(made) || typeof made['setup'] !== 'function') return { why: words.PLUGIN_NO_SETUP, unknown: [] }
    if (made['api'] !== PLUGIN_API) return { why: words.pluginApi(made['api'], PLUGIN_API), unknown: [] }
    const scratch = ensureScratch(project, plugin.name)
    // Its own copies: what a plugin fills in of what it was handed is not the project's.
    const given: PluginApp = { ...app, ...(app.server === undefined ? {} : { server: structuredClone(app.server) }), options: structuredClone(plugin.options) as Record<string, unknown>, ...(app.electron === undefined ? {} : { electron: structuredClone(app.electron) }), limits: { ...app.limits }, address: `/${PLUGINS_FOLDER}/${plugin.name}/`, scratch }
    const answer: unknown = await inPlugin(plugin.name, () => (made['setup'] as (app: PluginApp) => unknown).call(made, given))
    return setupOf(answer, isFields(answer) && answer['imports'] !== undefined ? shimNames(env) : [])
  } catch (error) {
    return { why: words.pluginThrew(error instanceof Error ? error.message : String(error)), unknown: [] }
  }
}

/** The first folder on the way to `dir` that is not there yet, undefined where `dir` is. */
function firstMissing (dir: string): string | undefined {
  let missing: string | undefined
  for (let at = dir; !existsSync(at); at = dirname(at)) missing = at
  return missing
}

/** Removes `dir` and each folder above it up to `top`, as long as each holds nothing. */
function removeEmpty (dir: string, top: string): void {
  for (let at = dir; existsSync(at) && readdirSync(at).length === 0; at = dirname(at)) {
    rmdirSync(at)
    if (at === top) return
  }
}

const realFolder = (path: string): string => (existsSync(path) ? realpathSync(path) : resolve(path))

/** Runs the `setup` of each plugin of `project`, once. A plugin that fails is a problem that names it. */
export async function loadPlugins (project: Project, { mode, env = process.env }: { mode: PluginApp['mode'], env?: NodeJS.ProcessEnv }): Promise<LoadedPlugins> {
  const installed = installedPlugins(project)
  const findings: Finding[] = Object.keys(project.settings.plugins ?? {})
    .filter((name) => !installed.some((plugin) => plugin.name === name))
    .map((name) => warning(words.PROJECT_FILE, words.pluginNotInstalled(name)))
  const wanted = installed.filter((plugin) => plugin.options !== false)
  const { server } = project.settings
  const noRunner = (): Finding[] => (server === undefined ? [] : [problem(words.PROJECT_FILE, words.serverNoRunner(server.with))])
  if (wanted.length === 0) return { ...NO_PLUGINS, findings: [...findings, ...noRunner()], mode }
  let read: readonly PluginSource[] = []
  const reader = await import('./sources.ts')
  const sources = once(() => (read = reader.projectSources(project)))
  const electron = project.settings.electron
  const app = {
    dir: project.dir,
    mode,
    env,
    appPath: electron === undefined ? SITE_APP_PATH : APP_PATH,
    ...(electron === undefined ? {} : { electron: { main: electron.main, ...(electron.preload === undefined ? {} : { preload: electron.preload }), processes: electron.processes ?? [] } }),
    limits: limits(),
    sources,
    ...(server === undefined ? {} : { server })
  }
  const plugins: LoadedPlugin[] = []
  const replace: Record<string, string | Replacement> = {}
  const kept: Record<string, string[]> = {}
  const replacedBy = new Map<string, string>()
  let started: LoadedPlugins['server']
  for (const plugin of wanted) {
    // `check` writes nothing: the folder a plugin is handed is there for its `setup` and goes again if it stayed empty.
    const scratch = scratchOf(project, plugin.name)
    const made = mode === 'check' ? firstMissing(scratch) : undefined
    const { setup, why, unknown } = await loaded(project, plugin, app, env)
    findings.push(...unknown.map((member) => warning(plugin.name, words.pluginUnknown(member, 'setup'))))
    if (setup === undefined) {
      findings.push(problem(plugin.name, why as string))
    } else {
      for (const [name, row] of Object.entries(setup.imports ?? {})) {
        const other = replacedBy.get(name)
        if (other !== undefined) findings.push(problem(plugin.name, words.pluginImportTwice(name, other)))
        replacedBy.set(name, plugin.name)
        replace[name] = row
        kept[name] = [realFolder(plugin.dir), realFolder(scratch)]
      }
      const module = server === undefined || !Object.hasOwn(setup.servers ?? {}, server.with) ? undefined : setup.servers?.[server.with]
      if (module !== undefined && started !== undefined) findings.push(problem(plugin.name, words.serverTwoRunners(server?.with ?? '', started.plugin)))
      else if (module !== undefined) started = { plugin: plugin.name, module }
      findings.push(...(setup.findings ?? []) as Finding[])
      plugins.push({ ...plugin, setup })
    }
    if (made !== undefined) removeEmpty(scratch, made)
  }
  if (server !== undefined && started === undefined) findings.push(...noRunner())
  markSaid(findings)
  return {
    plugins,
    findings,
    replace,
    kept,
    deferAddons: [...new Set(plugins.flatMap((plugin) => plugin.setup.deferAddons ?? []))],
    sources: [...new Set(plugins.flatMap((plugin) => plugin.setup.sources ?? []))],
    read: () => read.map((source) => source.path),
    ...(started === undefined ? {} : { server: started }),
    mode
  }
}

/** What the plugins ask of every bundle: the imports they replace, the add-ons to defer, and their files that run apart from the page. */
export const bundleExtras = (project: Project, loaded: LoadedPlugins): BundleExtras =>
  ({ replace: loaded.replace, kept: loaded.kept, deferAddons: loaded.deferAddons, apart: loaded.sources.map((file) => join(project.dir, file)) })

/** What the plugins add to the manifest, in the order they were found. */
export const pluginManifests = (loaded: LoadedPlugins): PluginManifest[] =>
  loaded.plugins.flatMap((plugin) => (plugin.setup.manifest === undefined ? [] : [{ plugin: plugin.name, manifest: plugin.setup.manifest }]))

/** The line that names what was found, or undefined for a project with no plugin. */
export const pluginsLine = (loaded: LoadedPlugins): string | undefined =>
  (loaded.plugins.length === 0 ? undefined : words.pluginsFound(loaded.plugins.map((plugin) => `${plugin.name} ${plugin.version}`)))
