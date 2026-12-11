// What `init` finds of an Electron app, each key of the `electron` block from where the app keeps it: the bundler configs
// (`init-electron-configs.ts`), the code of main and the preload (`init-electron-main.ts`) and the scripts
// (`init-electron-scripts.ts`). It reads with TypeScript's parser, so `init-electron.ts` loads it only for an Electron app.
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { mainPlaceFor } from '../electron/app.ts'
import { unlistedOf } from '../electron/file-reads.ts'
import type { UnlistedRead } from '../electron/file-reads.ts'
import type { Fields } from '../findings.ts'
import { runScript } from '../project-scripts.ts'
import { builtFrom, inProject, isFile, readConfigs } from './init-electron-configs.ts'
import type { Config } from './init-electron-configs.ts'
import { exposedBy, readMain } from './init-electron-main.ts'
import { namedConfigs, scriptsOf, scriptsReader } from './init-electron-scripts.ts'
import { managerOf } from './init-workspace.ts'

const HTML = /\.html?$/i
const SCHEME = /^([A-Za-z][A-Za-z0-9+.-]*):/

/** What init found of an Electron app; a key it did not find is absent. */
export interface Found {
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
  /** The scheme of its own main loads its page over, and the page its handler names where it names one: no page main loads as a file is taken then. */
  servedOver?: { scheme: string, page?: string }
  build?: string
  start?: { command: string, address: string }
  /** The files of the project main and the preload read from the app's folder by a path their code writes out: none is in `electron.files` yet. */
  unlisted: UnlistedRead[]
}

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

/** What the app in `root`, whose package.json is `pkg` and whose names to one folder deep are `files`, shows of each key. */
export function findElectron (root: string, pkg: Fields, files: readonly string[]): Found {
  const scripts = scriptsOf(pkg)
  const configs = readConfigs(root, files, namedConfigs(scripts))
  const given = String(pkg['main']).trim()
  const named = inProject(root, given) ?? given
  const sourceOf = (path: string): string | undefined => builtFrom(configs, path)?.source ?? (isFile(join(root, path)) ? path : undefined)
  const mainFrom = builtFrom(configs, named)
  const mainPath = mainFrom?.source ?? (isFile(join(root, named)) ? named : undefined)
  const found: Found = { named, pageBuilt: false, unlisted: [] }
  if (mainPath === undefined) return withPage(found, root, configs, scripts, pkg, files, undefined)
  // `__dirname` in main's code is the folder of the file that runs: the built main for a bundle, each file's own for tsc.
  const dirnameOf = (file: string): string => {
    if (mainFrom === undefined) return dirname(file)
    const built = mainFrom.config.builtDirOf?.(inProject(root, file) ?? '')
    return built === undefined ? dirname(join(root, named)) : join(root, built)
  }
  const read = readMain(root, join(root, mainPath), dirnameOf)
  found.main = { path: mainPath, handlers: read.handlers }
  const builtAndSource = (path: string | undefined): { built: string, source: string } | undefined => {
    const source = path === undefined ? undefined : sourceOf(path)
    return path === undefined || source === undefined ? undefined : { built: path, source }
  }
  const setting = read.preloads.map((one) => ({ ...one, found: one.values.map((value) => builtAndSource(fileNamed(root, value, 'file'))).find((path) => path !== undefined) }))
  const preload = setting.find((one) => one.found !== undefined)?.found ?? (setting.length > 0 ? undefined : configs.flatMap((config) => config.entries).find((entry) => entry.preload))
  const exposed = preload === undefined ? undefined : exposedBy(root, join(root, preload.source))
  if (preload !== undefined) found.preload = { path: preload.source, ...(preload.built === preload.source ? {} : { built: preload.built }), exposed: exposed?.names ?? [] }
  else if (setting[0] !== undefined) found.preloadUnread = { file: setting[0].file, line: setting[0].line }
  found.unlisted = unlistedOf(root, [...read.reads, ...(exposed?.reads ?? [])], mainPlaceFor(pkg['main'], mainPath), [])
  // A window that loads an address of a scheme main serves itself shows the page that handler answers with: a file it loads as well
  // is one it shows meanwhile, or in development.
  const schemes = read.loads.filter((load) => load.kind === 'url').flatMap((load) => load.values).map((value) => SCHEME.exec(value)?.[1]?.toLowerCase())
  const own = read.served.find((one) => schemes.includes(one.scheme))
  if (own !== undefined) found.servedOver = own
  const loaded = own !== undefined ? undefined : read.loads.flatMap((load) => load.values.map((value) => fileNamed(root, value, load.kind))).find((path) => path !== undefined && HTML.test(path))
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
  const manager = managerOf(root, pkg, files)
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
