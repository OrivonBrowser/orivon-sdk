// `init` in an Electron app: a project whose package.json depends on `electron` and names a `main`. It finds the keys of
// the `electron` block of orivon.json, each from where the app itself keeps it:
// - `main`: the source a bundler config or tsconfig.json builds into package.json's `main`, else that file itself;
// - `preload`: the file main names in `webPreferences.preload` (its source, when a config builds it), else the entry of a
//   bundler config made for a preload;
// - `page`: the HTML file main's window loads, else the page a bundler config writes (the one beside the built main when
//   there are several);
// - `build`: the widest script that builds the page and packages nothing; `start`: a script that serves the page with its
//   bundler's dev server (`init-electron-scripts.ts`).
// It prints the "Electron app found" block, with a row that says what to write by hand for a key it cannot find, writes
// orivon.json with the `electron` block alone, and edits no other file.
import { writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { columns } from '../detect/table.ts'
import { isFields, problem } from '../findings.ts'
import type { Fields } from '../findings.ts'
import { hasDependency } from '../framework-detect.ts'
import type { Io } from '../main.ts'
import { DEFAULTS } from '../project-settings.ts'
import { packageManagerOf, runScript } from '../project-scripts.ts'
import * as words from '../words.ts'
import { builtFrom, inProject, isFile, readConfigs } from './init-electron-configs.ts'
import type { Config } from './init-electron-configs.ts'
import { exposedBy, readMain } from './init-electron-main.ts'
import { namedConfigs, scriptsOf, scriptsReader } from './init-electron-scripts.ts'

const DEPENDENCY_LISTS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']
const HTML = /\.html?$/i
const DESKTOP_OUT = 'dist'

/** What init found of an Electron app; a key it did not find is absent. */
interface Found {
  /** package.json's `main`, from the project's folder. */
  named: string
  main?: { path: string, handlers: number }
  /** The preload's source, and the file the desktop build writes from it when that is another. */
  preload?: { path: string, built?: string, exposed: string[] }
  /** Where main sets a preload init cannot tell the source of. */
  preloadUnread?: { file: string, line: number }
  page?: string
  /** Whether the page is a file a build writes, not one in the source. */
  pageBuilt: boolean
  build?: string
  start?: { command: string, address: string }
}

/** Whether `pkg` is an Electron app's: it depends on `electron` and names a `main`. */
export const isElectronApp = (pkg: Fields): boolean => hasDependency(pkg, 'electron') && typeof pkg['main'] === 'string' && pkg['main'].trim() !== ''

const packagesOf = (pkg: Fields): Set<string> => new Set(DEPENDENCY_LISTS.flatMap((list) => (isFields(pkg[list]) ? Object.keys(pkg[list]) : [])))

/** The project-relative file a path a window or a preload setting names stands for: a `file://` address read as its path, a relative path from the app's folder. */
function fileNamed (root: string, value: string, kind: 'file' | 'url'): string | undefined {
  if (kind === 'url' && !value.startsWith('file://')) return undefined
  let path = value
  if (kind === 'url') {
    try {
      path = decodeURI(value.slice('file://'.length).replace(/^\/(?=[A-Za-z]:)/, ''))
    } catch {
      return undefined
    }
  }
  return inProject(root, isAbsolute(path) ? path : resolve(root, path))
}

function findElectron (root: string, pkg: Fields, files: readonly string[]): Found {
  const scripts = scriptsOf(pkg)
  const configs = readConfigs(root, files, namedConfigs(scripts))
  const packages = packagesOf(pkg)
  const given = String(pkg['main']).trim()
  const named = inProject(root, given) ?? given
  const sourceOf = (path: string): string | undefined => builtFrom(configs, path)?.source ?? (isFile(join(root, path)) ? path : undefined)
  const mainFrom = builtFrom(configs, named)
  const mainPath = mainFrom?.source ?? (isFile(join(root, named)) ? named : undefined)
  const found: Found = { named, pageBuilt: false }
  if (mainPath === undefined) return withPage(found, root, configs, scripts, pkg, files, undefined)
  // `__dirname` in main's code is the folder of the file that runs: the built main for a bundle, each file's own for tsc.
  const dirnameOf = (file: string): string => {
    if (mainFrom === undefined) return dirname(file)
    const built = mainFrom.config.builtDirOf?.(inProject(root, file) ?? '')
    return built === undefined ? dirname(join(root, named)) : join(root, built)
  }
  const read = readMain(root, join(root, mainPath), dirnameOf, packages)
  found.main = { path: mainPath, handlers: read.handlers }
  const builtAndSource = (path: string | undefined): { built: string, source: string } | undefined => {
    const source = path === undefined ? undefined : sourceOf(path)
    return path === undefined || source === undefined ? undefined : { built: path, source }
  }
  const setting = read.preloads.map((one) => ({ ...one, found: one.values.map((value) => builtAndSource(fileNamed(root, value, 'file'))).find((path) => path !== undefined) }))
  const preload = setting.find((one) => one.found !== undefined)?.found ?? (setting.length > 0 ? undefined : configs.flatMap((config) => config.entries).find((entry) => entry.preload))
  if (preload !== undefined) found.preload = { path: preload.source, ...(preload.built === preload.source ? {} : { built: preload.built }), exposed: exposedBy(root, join(root, preload.source), packages) }
  else if (setting[0] !== undefined) found.preloadUnread = { file: setting[0].file, line: setting[0].line }
  const loaded = read.loads.flatMap((load) => load.values.map((value) => fileNamed(root, value, load.kind))).find((path) => path !== undefined && HTML.test(path))
  return withPage(found, root, configs, scripts, pkg, files, loaded)
}

/** `found` with its page (the one main loads, else one a config writes), and the build and start of that page. */
function withPage (found: Found, root: string, configs: readonly Config[], scripts: Readonly<Record<string, string>>, pkg: Fields, files: readonly string[], loaded: string | undefined): Found {
  const written = [...new Set(configs.flatMap((config) => config.pages))]
  const beside = written.filter((page) => dirname(page) === dirname(found.named))
  const page = loaded ?? (written.length === 1 ? written[0] : beside.length === 1 ? beside[0] : undefined)
  const producers = page === undefined ? [] : configs.filter((config) => config.pages.includes(page))
  const reader = scriptsReader(root, scripts)
  // With no config that writes the page, the configs that build main or the preload are what the build runs.
  const buildsPreload = (config: Config): boolean => found.preload !== undefined && (config.entries.some((entry) => entry.source === found.preload?.path) || config.builtDirOf?.(found.preload.path) !== undefined)
  const builders = producers.length > 0 ? producers : configs.filter((config) => builtFrom([config], found.named) !== undefined || buildsPreload(config))
  const manager = packageManagerOf(pkg, files)
  const build = reader.build(builders)
  const start = reader.start(producers.filter((config) => config.tool !== 'tsc'))
  return {
    ...found,
    ...(page === undefined ? {} : { page }),
    pageBuilt: page !== undefined && (producers.length > 0 || !isFile(join(root, page))),
    ...(build === undefined ? {} : { build: runScript(manager, build) }),
    ...(start === undefined ? {} : { start: { command: runScript(manager, start.name), address: start.address } })
  }
}

/** The rows of the "Electron app found" block. */
function rowsOf (found: Found): string[][] {
  const none = words.electronNoneFound
  const rows = words.ELECTRON_ROWS
  const inDist = [found.named, found.preload?.built, found.page].some((path) => path !== undefined && (path === DESKTOP_OUT || path.startsWith(`${DESKTOP_OUT}/`)))
  return [
    found.main === undefined ? [rows.main, none, words.electronMainByHand(found.named)] : [rows.main, found.main.path, ...(found.main.handlers === 0 ? [] : [words.electronHandlers(found.main.handlers)])],
    found.preload !== undefined ? [rows.preload, found.preload.path, ...(found.preload.exposed.length === 0 ? [] : [words.electronExposed(found.preload.exposed)])]
      : [rows.preload, none, ...(found.preloadUnread === undefined ? [] : [words.electronPreloadByHand(found.preloadUnread.file, found.preloadUnread.line)])],
    found.page === undefined ? [rows.page, none, words.electronPageByHand] : [rows.page, found.page],
    found.build !== undefined ? [rows.build, found.build] : [rows.build, none, ...(found.page !== undefined && found.pageBuilt ? [words.electronBuildByHand(found.page)] : [])],
    found.start === undefined ? [rows.start, none] : [rows.start, found.start.command, found.start.address],
    [rows.output, `${DEFAULTS.electronOut}/`, ...(inDist ? [words.electronOutBeside] : [])]
  ]
}

/** The text of orivon.json: the `electron` block alone, with the keys init found. */
function projectText (found: Found): string {
  const electron = {
    ...(found.main === undefined ? {} : { main: found.main.path }),
    ...(found.preload === undefined ? {} : { preload: found.preload.path }),
    ...(found.page === undefined ? {} : { page: found.page }),
    ...(found.build === undefined ? {} : { build: found.build }),
    ...(found.start === undefined ? {} : { start: found.start.command })
  }
  return `${JSON.stringify({ electron }, null, 2)}\n`
}

/**
 * `init` in the project at `root` when it is an Electron app: what it found, then orivon.json written; the exit code, 1 when
 * `main` or `page` is left to write by hand. Undefined for a project that is not one, which init goes on with as any other.
 */
export function initElectron (root: string, pkg: Fields, files: readonly string[], io: Io): number | undefined {
  if (!isElectronApp(pkg)) return undefined
  const found = findElectron(root, pkg, files)
  for (const line of [words.ELECTRON_FOUND, ...columns(rowsOf(found))]) io.out(line)
  try {
    writeFileSync(join(root, words.PROJECT_FILE), projectText(found), { flag: 'wx' })
  } catch (error) {
    io.out(words.findingLine(problem(root, words.initCannotWrite((error as Error).message))))
    return 1
  }
  io.out(words.electronWrote)
  return found.main === undefined || found.page === undefined ? 1 : 0
}
