// The project the command line works on: the folder, its `orivon.json` and `package.json`, and what the file asks of the
// SDK as distinct from what it says to the browser. `loadProject` reads a folder into one and never throws: what is wrong
// is a list of findings, as it is for every file the SDK reads. Every key of `orivon.json` is optional, and so is the file.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import type { Manifest } from 'orivon-contracts'
import { pictureProblems } from './bundle/visitor-pictures.ts'
import { isFields, problem, warning } from './findings.ts'
import type { Fields, Finding } from './findings.ts'
import { detect as detectFramework } from './framework-detect.ts'
import { FRAMEWORKS, SITE_FOLDERS } from './frameworks.ts'
import type { Framework } from './frameworks.ts'
import { locate } from './json-position.ts'
import { listProject } from './project-files.ts'
import { DEFAULTS, GATES, MANIFEST_KEYS, SDK_KEYS, STATE_FOLDER, nearestOf, readSettings } from './project-settings.ts'
import type { Gate } from './project-settings.ts'
import { factsOf, fillRow } from './site-project.ts'
import { pluginPages } from './plugins/installed.ts'
import type { OtherPages, PluginPages } from './plugins/installed.ts'
import type { ServerSettings } from './server/settings.ts'
import type { TerminalSettings } from './terminal/settings.ts'
import type { LinuxSettings } from './linux/settings.ts'
import { implicitLinux } from './linux/implicit.ts'
import * as words from './words.ts'

export type { Gate }

/** The Store listing's fields that only the publisher can write, for an integration. */
export interface Listing {
  title?: string
  description?: string
  git?: string
  reproduce?: string
  license?: string
  changelog?: string
  /** The Swarm address of the bundle (`bzz://` and 64 hex digits), when the publisher keeps one beside the IPFS one. */
  bzz?: string
  /** An address, or a file of the site folder: the Store reads it from the bundle. */
  picture?: string
  screenshots?: string[]
}

/** The command that makes the site, and the folder it writes it to. */
export interface Build {
  command: string
  output: string
}

/** The command that serves the project while it is edited, and the loopback address that server answers at. */
export interface Start {
  command: string
  url: string
}

/** The visitor page, as `orivon.json` spells it out: each member is optional. */
export interface GateSettings {
  mode?: Gate
  /** The `.eth` name, or `ipfs://` or `ipns://` address, the visitor page hands to Orivon when the site is opened on an ordinary domain. */
  address?: string
  /** The path the site is served under on an ordinary host, such as `/repo`. */
  mount?: string
  /** What the visitor page names the site by, one line; left out, the page's own `<title>`. */
  title?: string
  /** What the visitor page says of the site, one line. */
  description?: string
  /** The site's icon and the picture behind the page, as paths from the folder that holds `orivon.json`; left out, the visitor page's own. */
  icon?: string
  background?: string
}

/** The visitor page as `build` places it: the mode with its default taken, and each other key where the project names it. */
export interface ResolvedGate extends GateSettings {
  mode: Gate
}

/** The `electron` block of `orivon.json`: an Electron app's source and the commands that build and start it. Every path starts at the folder that holds `orivon.json`. */
export interface ElectronSettings {
  /** The main process, as source. */
  main: string
  /** The preload script, as source. */
  preload?: string
  /** The built HTML page, or the pages: the first is the tab, and the manifest's `entry`. */
  page: string | string[]
  /** The command that builds the app; an app with no build has none. */
  build?: string
  /** The command that starts the app's own server, when it has one. */
  start?: string
  /** Every file the app starts as a process or loads at run time by path. */
  processes?: string[]
  /** Files the app reads at run time, carried with the site. */
  files?: string[]
}

/** The keys of `orivon.json` that steer the SDK and are never written to the served manifest, with the defaults applied. */
export interface ProjectSettings {
  /** `react`, `vue`, `svelte`, `next`, `sveltekit`, `html` or another row of `frameworks.ts`. Left out: detected from the folder. */
  framework?: string
  /** `false`: capabilities come from the file only; detection still runs and warns. Default `true`. */
  detectPermissions: boolean
  /** `false`: the page reads as Node even when it imports `electron`. Default `true`. */
  identifyAsElectron: boolean
  /** `true`: `build` ships the source maps of the project's own build, and writes one beside each script it bundles. Default `false`: it ships none. */
  keepSourceMaps: boolean
  /** Default: none. */
  electron?: ElectronSettings
  /** A server of the project's own that serves its pages. Default: none. */
  server?: ServerSettings
  /** A program of the terminal, with no pages of its own. Default: none. */
  terminal?: TerminalSettings
  /** Replaces the build command and output folder of the framework's row. Left out: the row's own. */
  build?: Build
  /** Replaces the command that serves the project and the address it answers at. Left out: the row's own. */
  start?: Start
  /** Where `start` listens, at 127.0.0.1. Default `4780`. */
  port: number
  /** The output folder. Default `dist`, or `dist-orivon` for a program with builds of its own: an `electron`, a `server` or a `terminal` block, or a plugin that runs the project itself. */
  out: string
  /** The visitor page: a mode, or the mode with the address and mount it hands to Orivon. Default `page`. */
  gate: Gate | GateSettings
  /** The folder that holds `.well-known/orivon.json`, for a site with no build. */
  site?: string
  /** A Linux program the site is: what runs, what it is given, and how it is built. */
  linux?: LinuxSettings
  /** What a plugin of the SDK is told, by its package name; `false` leaves it out. */
  plugins?: Record<string, Record<string, unknown> | false>
  /** The Store listing's fields, for an integration. */
  listing?: Listing
  /** The Orivon the project is checked against, as a release or a commit of the compatibility table. Default: the newest. */
  orivon?: string
  /** The IPNS name `release ipns` publishes under, `k51...`. Its key is not in the project. */
  ipns?: string
}

export interface Project {
  /** The folder of `orivon.json`, or the working folder when there is none. */
  dir: string
  /** The absolute path of `orivon.json`, `null` when absent. */
  file: string | null
  /** The SDK keys of the file, defaults applied. */
  settings: ProjectSettings
  /** The manifest keys of the file, as written. */
  manifestSource: Partial<Manifest>
  packageJson: Record<string, unknown> | null
  /** The folder of pages an installed plugin brings, where orivon.json says nothing of what the site is made from: it is the site then. */
  pluginPages?: string
  /** Where two plugins bring pages: the one whose pages these are, and what the site is made of without it. */
  pagesChosen?: { taken: string, other: OtherPages }
  /** `<dir>/.orivon`. */
  stateDir: string
  /** `<dir>/<settings.out>`. */
  outDir: string
}

/** The project of a folder, or the findings that say what is wrong with its files: a project may come with warnings, and does not come when a file cannot be read. */
export interface ProjectResult {
  project?: Project
  findings: Finding[]
}

const PACKAGE_FILE = 'package.json'
/** The keys of orivon.json that say what the site is made from, whatever plugins there are. */
const SITE_KEYS = ['electron', 'server', 'terminal', 'build', 'site', 'linux'] as const

/** Every setting at its default: the settings of a folder with no `orivon.json`. */
export const DEFAULT_SETTINGS: ProjectSettings = { detectPermissions: true, identifyAsElectron: true, keepSourceMaps: false, port: DEFAULTS.port, out: DEFAULTS.out, gate: DEFAULTS.gate }

/** The text of the file at `path`, undefined when there is none, or why it cannot be read. */
function readText (path: string): { text?: string } | { why: string } {
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path)) }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}
    return { why: error instanceof TypeError ? words.NOT_UTF8 : (error as Error).message }
  }
}

/** `package.json` as an object, null when there is none, with a warning when there is one that does not read. */
function readPackage (dir: string, findings: Finding[]): Fields | null {
  const read = readText(join(dir, PACKAGE_FILE))
  if ('why' in read || read.text === undefined) {
    if ('why' in read) findings.push(warning(PACKAGE_FILE, words.projectPackageUnreadable(read.why)))
    return null
  }
  try {
    const parsed: unknown = JSON.parse(read.text)
    if (isFields(parsed)) return parsed
    findings.push(warning(PACKAGE_FILE, words.projectPackageUnreadable(words.projectNotObject(parsed))))
  } catch (error) {
    findings.push(warning(PACKAGE_FILE, words.projectPackageUnreadable((error as Error).message)))
  }
  return null
}

const isSdkKey = (key: string): boolean => (SDK_KEYS as readonly string[]).includes(key)
const isManifestKey = (key: string): boolean => (MANIFEST_KEYS as readonly string[]).includes(key)

/** The settings and the manifest keys of the text of `orivon.json` (none: the file is absent), or the findings that say what is wrong with it. */
export function parseProjectText (text: string | undefined, shown: string = words.PROJECT_FILE): { settings?: ProjectSettings, manifestSource: Fields, findings: Finding[] } {
  const manifestSource: Fields = {}
  let raw: unknown = {}
  if (text !== undefined) {
    try {
      raw = JSON.parse(text)
    } catch (error) {
      const at = locate(text, error)
      return { manifestSource, findings: [problem(shown, words.projectSyntax(at.line, at.column, at.reason))] }
    }
  }
  if (!isFields(raw)) return { manifestSource, findings: [problem(shown, words.projectNotObject(raw))] }
  const findings: Finding[] = []
  const sdk: Fields = {}
  for (const [key, value] of Object.entries(raw)) {
    if (key === '$schema') continue
    if (isSdkKey(key)) sdk[key] = value
    else if (isManifestKey(key)) manifestSource[key] = value
    else if (key === 'assets') findings.push(problem(shown, words.projectAssets))
    else findings.push(problem(shown, words.projectExtraKey('', key, nearestOf(key, [...SDK_KEYS, ...MANIFEST_KEYS]))))
  }
  const settings = readSettings(sdk, shown, findings)
  return { ...(settings === undefined || findings.length > 0 ? {} : { settings }), manifestSource, findings }
}

/** Whether `dir` holds a page where a site of plain pages has one. */
export const holdsPage = (dir: string): boolean => ['', ...SITE_FOLDERS].some((folder) => existsSync(join(dir, folder, ROOT_PAGE)))

/**
 * The pages a plugin brings for `own`, unless orivon.json says what the site is made from. `"framework": "html"` and `start` say
 * that a project is no program for a plugin to run; the pages another plugin brings are a folder of pages, and `start` serves them.
 */
function pagesBrought (own: Omit<Project, 'outDir'>): PluginPages | undefined {
  const { dir, settings } = own
  const { framework, start } = settings
  if (SITE_KEYS.some((key) => settings[key] !== undefined) || (framework !== undefined && !PAGES_FRAMEWORKS.includes(framework))) return undefined
  return pluginPages(own, {
    written: framework !== undefined || start !== undefined,
    found: () => holdsPage(dir) || (framework === undefined && frameworkOf({ ...own, outDir: dir }) !== undefined)
  })
}

/** The project `dir` holds, its findings named after `shown`, the way the developer reaches the file. */
export function readProject (dir: string, shown: string = words.PROJECT_FILE): ProjectResult {
  const path = join(dir, words.PROJECT_FILE)
  const read = readText(path)
  if ('why' in read) return { findings: [problem(shown, words.projectUnreadable(read.why))] }
  const { settings, manifestSource, findings } = parseProjectText(read.text, shown)
  if (settings === undefined) return { findings }
  const pictures = pictureProblems(dir, gateOf(settings), shown)
  if (pictures.length > 0) return { findings: [...findings, ...pictures] }
  const packageJson = readPackage(dir, findings)
  const own = { dir, file: read.text === undefined ? null : path, settings, manifestSource: manifestSource as Partial<Manifest>, packageJson, stateDir: join(dir, STATE_FOLDER) }
  const pages = pagesBrought(own)
  // A project that is itself the program is no Linux one, whatever sources its folder holds, and has builds of its own, whose
  // folder is usually `dist`.
  if (pages?.runsProject === true) {
    if ((JSON.parse(read.text ?? '{}') as Fields)['out'] === undefined) settings.out = DEFAULTS.electronOut
  } else {
    const linux = read.text === undefined ? implicitLinux(dir, packageJson) : undefined
    if (linux !== undefined) settings.linux = linux
  }
  const brought = pages === undefined || settings.linux !== undefined ? {} : { pluginPages: pages.dir, ...(pages.other === undefined ? {} : { pagesChosen: { taken: pages.name, other: pages.other } }) }
  return { project: { ...own, ...brought, outDir: join(dir, settings.out) }, findings }
}

/** The project that `dir` holds. */
export function loadProject (dir: string): ProjectResult {
  return readProject(dir)
}

/**
 * The project a command works on: the one in `cwd`, or the one `--config` names, as the folder that holds `orivon.json` or as
 * the path of that file. A folder with no `orivon.json` is a project at its defaults; a file `--config` names must be there.
 * `shown` is the file as a finding names it: the way the developer reaches it from `cwd`.
 */
export function projectAt (cwd: string, path?: string): ProjectResult & { shown: string } {
  if (path === undefined) return { ...readProject(cwd), shown: words.PROJECT_FILE }
  const full = resolve(cwd, path)
  let folder = false
  try {
    folder = statSync(full).isDirectory()
  } catch {
    // Nothing there: named as a file, it is said to be missing below.
  }
  if (folder) {
    const shown = join(path, words.PROJECT_FILE)
    return { ...readProject(full, shown), shown }
  }
  if (basename(full) !== words.PROJECT_FILE) return { findings: [problem(path, words.projectPathNamed)], shown: path }
  const read = readText(full)
  if (!('why' in read) && read.text === undefined) return { findings: [problem(path, words.projectMissing)], shown: path }
  return { ...readProject(dirname(full), path), shown: path }
}

/** The visitor page `build` places for this project: the mode (`page` when none is written) and each other key it names. */
export function gateOf (settings: ProjectSettings): ResolvedGate {
  const { gate } = settings
  const { mode, ...given }: GateSettings = typeof gate === 'string' ? { mode: gate } : gate
  return { mode: mode ?? DEFAULTS.gate, ...given }
}

/** What makes a project's site when `build` makes it: the project's own Vite or Next.js, the SDK from a folder of pages, a command, or the SDK from the parts of an Electron app or around a program, a server or one of the terminal. */
export type Maker = 'vite' | 'next' | 'static' | 'command' | 'electron' | 'server'

/** How `build` and `start` make and serve a project's site. */
export interface Making {
  maker: Maker
  /** The command that makes the site and the folder it writes, when a command does: the file's own, else the one of a framework the SDK only wraps. */
  build?: Build
  /** The command that serves the project and where it answers, when a command does: the file's own, else the one of a framework the SDK only wraps. */
  start?: Start
  /** The folder the project's framework writes when it is run by itself, which `build` may replace with its own. */
  output?: string
}

/** The names of `framework` whose project is built through its own Vite, and those of a folder of pages. */
export const VITE_FRAMEWORKS = ['vite', 'react', 'vue', 'svelte']
const PAGES_FRAMEWORKS = ['html', 'plain']
const NEXT_FRAMEWORK = 'next'
const ROOT_PAGE = 'index.html'

const rowOf = (id: string): Framework | undefined => FRAMEWORKS.find((row) => row.id === id)

/**
 * The framework of `project`: the one `orivon.json` names, a folder of pages for a plugin's, else the one its folder shows. A folder with no `orivon.json` is
 * never read as a folder of pages, and one with the file is when a page stands at its root.
 */
export function frameworkOf (project: Project): string | undefined {
  if (project.settings.framework !== undefined) return project.settings.framework
  if (project.pluginPages !== undefined) return 'html'
  try {
    const files = listProject(project.dir)
    const found = detectFramework(files, project.packageJson ?? {})
    if (found === 'unknown') return undefined
    if (!PAGES_FRAMEWORKS.includes(found.id)) return found.id
    return project.file !== null && files.includes(ROOT_PAGE) ? found.id : undefined
  } catch {
    return undefined
  }
}

/** angular.json of the project as an object, when it has one that reads. */
function angularOf (dir: string): Fields | undefined {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(dir, 'angular.json'), 'utf8'))
    return isFields(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

/** The build and the dev server of a framework's row, each `{project}` and `{entry}` filled from the folder. */
function rowCommands (project: Project, row: Framework): { build?: Build, start?: Start } {
  const fill = (text: string): string => (text.includes('{') ? fillRow(text, factsOf(listProject(project.dir), project.packageJson ?? {}, basename(project.dir), angularOf(project.dir))) : text)
  return {
    ...(row.build === undefined ? {} : { build: { command: fill(row.build.command), output: fill(row.build.output) } }),
    ...(row.dev === undefined ? {} : { start: { command: fill(row.dev.command), url: row.dev.url } })
  }
}

/**
 * How the site of `project` is made, or undefined for a site that is files already and for a project that names nothing to make
 * one from. An `electron` block makes the project an Electron app, whatever else its folder shows: the SDK makes its site from the
 * parts the block names. A `build` the file writes is the developer's own command, and the project is made by it. Otherwise the framework
 * says: a Vite project is built and served through its own Vite, a Next.js project through its own Next.js, a folder of pages
 * by the SDK, and any other framework by the commands of its row. A `start` the file writes serves the project in place of
 * what its framework would. This is the one reading of `framework` that decides how a project is made.
 */
export function makingOf (project: Project): Making | undefined {
  const { settings } = project
  if (settings.site !== undefined) return undefined
  const start = settings.start === undefined ? {} : { start: settings.start }
  if (settings.electron !== undefined) return { maker: 'electron', ...start }
  if (settings.server !== undefined || settings.terminal !== undefined) return { maker: 'server' }
  if (settings.build !== undefined) return { maker: 'command', build: settings.build, ...start, output: settings.build.output }
  const framework = frameworkOf(project)
  // A Linux program with no page at the root has the display's.
  if (framework === undefined) return settings.linux === undefined || existsSync(join(project.dir, ROOT_PAGE)) ? undefined : { maker: 'static', ...start }
  if (VITE_FRAMEWORKS.includes(framework)) return { maker: 'vite', ...start, output: rowOf('vite')?.build?.output ?? DEFAULTS.out }
  if (framework === NEXT_FRAMEWORK) return { maker: 'next', ...start, output: rowOf(NEXT_FRAMEWORK)?.build?.output ?? DEFAULTS.out }
  if (PAGES_FRAMEWORKS.includes(framework)) return { maker: 'static', ...start }
  const row = rowOf(framework)
  const commands = row === undefined ? {} : rowCommands(project, row)
  return commands.build === undefined ? undefined : { maker: 'command', ...commands, ...start, output: commands.build.output }
}

/** The site folder the commands read, how a developer types it from the project, and what makes it when `build` does. */
export interface ProjectSite {
  name: string
  dir: string
  /** The command that makes the site and the folder it writes, when a command does. */
  build?: Build
  /** What makes the site; left out for a site that is files already. */
  maker?: Maker
}

/**
 * Where the project's site is: the out folder `build` writes, for a project a command or its framework builds; the folder `site`
 * names, for a site that is files already, whose manifest is the one in that folder; or a problem when the project names neither.
 */
export function siteOf (project: Project, shown: string = words.PROJECT_FILE): { site?: ProjectSite, findings: Finding[] } {
  const { settings } = project
  const making = makingOf(project)
  if (making !== undefined) return { site: { name: settings.out, dir: project.outDir, ...(making.build === undefined ? {} : { build: making.build }), maker: making.maker }, findings: [] }
  if (settings.site === undefined) return { findings: [problem(shown, project.file === null ? words.projectNoFile : words.projectNoSite)] }
  const written = Object.keys(project.manifestSource)
  if (written.length > 0) return { findings: [problem(shown, words.projectManifestWithSite(written, settings.site))] }
  return { site: { name: settings.site, dir: join(project.dir, settings.site) }, findings: [] }
}

export { GATES }
