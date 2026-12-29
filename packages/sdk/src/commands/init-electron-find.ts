// What `init` finds of an Electron app, each key of the `electron` block from where the app keeps it: the bundler configs
// (`init-electron-configs.ts`), the code of main and the preload (`init-electron-main.ts`) and the scripts
// (`init-electron-scripts.ts`). It reads with TypeScript's parser, so `init-electron.ts` loads it only for an Electron app.
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { mainPlaceFor } from '../electron/app.ts'
import { unlistedOf } from '../electron/file-reads.ts'
import type { UnlistedRead } from '../electron/file-reads.ts'
import type { Fields } from '../findings.ts'
import { hasDependency } from '../framework-detect.ts'
import { runScript } from '../project-scripts.ts'
import { USUAL_CONFIG, builtFrom, inProject, isFile, readConfigs, sourceFile } from './init-electron-configs.ts'
import type { Config } from './init-electron-configs.ts'
import { appFiles, mainByContent, onlyLeadsToMain } from './init-electron-files.ts'
import { liveStart } from './init-electron-live.ts'
import type { LiveStart } from './init-electron-live.ts'
import { exposedBy, readMain } from './init-electron-main.ts'
import { pageOf } from './init-electron-pages.ts'
import type { PageFound } from './init-electron-pages.ts'
import { namedConfigs, scriptsOf, scriptsReader, stepsOf } from './init-electron-scripts.ts'
import { toolConfigs } from './init-electron-tools.ts'
import { managerOf } from './init-workspace.ts'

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
  /** How the page was told. */
  pageBy?: PageFound
  /** Whether main's windows load addresses of the web, and no page of the app. */
  remote?: boolean
  /** Whether the page is a file a build writes, not one in the source. */
  pageBuilt: boolean
  /** The scheme of its own main loads its page over, and the page its handler names where it names one: no page main loads as a file is taken then. */
  servedOver?: { scheme: string, page?: string }
  build?: string
  /** What serves the page alone: a script of package.json, or the command init makes, with the script it runs. */
  start?: LiveStart
  /** The files of the project main and the preload read from the app's folder by a path their code writes out: none is in `electron.files` yet. */
  unlisted: UnlistedRead[]
}

/** The project-relative file the path a preload setting names stands for: a relative path from the app's folder. */
const fileNamed = (root: string, value: string): string | undefined => inProject(root, isAbsolute(value) ? value : resolve(root, value))

/** What the app in `root`, whose package.json is `pkg` and whose names to one folder deep are `files` and whose built main is `main`, shows of each key. */
export function findElectron (root: string, pkg: Fields, files: readonly string[], main = String(pkg['main'])): Found {
  const scripts = scriptsOf(pkg)
  const all = appFiles(root)
  const given = main.trim()
  const named = inProject(root, given) ?? given
  const read = readConfigs(root, all, namedConfigs(scripts), named)
  const tools = toolConfigs(root, pkg, files, read.filter((config) => config.tool === 'vite'), Object.values(scripts).flatMap(stepsOf))
  // A config a tool runs with a folder of its own to write into is read by that tool alone.
  const configs = [...tools.configs, ...read.filter((config) => !tools.configs.some((one) => one.outDir !== undefined && one.file === config.file))]
  const sourceOf = (path: string): string | undefined => builtFrom(configs, path)?.source ?? (isFile(join(root, path)) ? path : undefined)
  // A main tsc writes beside its source is not there before the first build.
  const packaged = all.filter((file) => file.endsWith('/package.json') && named.startsWith(`${dirname(file)}/`)).at(-1)
  const appPath = packaged === undefined || typeof pkg['main'] === 'string' ? root : join(root, dirname(packaged))
  const there = [named, `${named}.js`, `${named}/index.js`, sourceFile(root, named.replace(/\.[cm]?js$/, ''))].find((path) => isFile(join(root, path)))
  const mainFrom = builtFrom(configs, named)
  const source = [mainFrom?.source ?? there].find((path) => path !== undefined && isFile(join(root, path)))
  let mainPath = source ?? mainByContent(root, named, all)
  const found: Found = { named, pageBuilt: false, unlisted: [] }
  if (mainPath === undefined) return withPage(found, root, configs, scripts, pkg, files, pageOf({ root, named, configs, files: all, read: undefined }))
  // `__dirname` in main's code is the folder of the file that runs: the built main for a bundle, each file's own for tsc.
  const dirnameOf = (file: string): string => {
    if (mainFrom === undefined) return mainPath === there ? dirname(file) : dirname(join(root, named))
    const built = mainFrom.config.builtDirOf?.(inProject(root, file) ?? '')
    return built === undefined ? dirname(join(root, named)) : join(root, built)
  }
  let shown = readMain(root, join(root, mainPath), dirnameOf, tools.globals, appPath)
  if (!shown.electron && onlyLeadsToMain(root, mainPath)) {
    const other = mainByContent(root, named, all)
    if (other !== undefined) {
      mainPath = other
      shown = readMain(root, join(root, other), dirnameOf, tools.globals, appPath)
    }
  }
  found.main = { path: mainPath, handlers: shown.handlers }
  const builtAndSource = (path: string | undefined): { built: string, source: string } | undefined => {
    const source = path === undefined ? undefined : sourceOf(path)
    return path === undefined || source === undefined ? undefined : { built: path, source }
  }
  const setting = shown.preloads.map((one) => ({ ...one, found: one.values.map((value) => builtAndSource(fileNamed(root, value))).find((path) => path !== undefined) }))
  const preload = setting.find((one) => one.found !== undefined)?.found ?? (setting.length > 0 ? undefined : configs.flatMap((config) => config.entries).find((entry) => entry.preload))
  const exposed = preload === undefined ? undefined : exposedBy(root, join(root, preload.source))
  if (preload !== undefined) found.preload = { path: preload.source, ...(preload.built === preload.source ? {} : { built: preload.built }), exposed: exposed?.names ?? [] }
  else if (setting[0] !== undefined) found.preloadUnread = { file: setting[0].file, line: setting[0].line }
  found.unlisted = unlistedOf(root, [...shown.reads, ...(exposed?.reads ?? [])], mainPlaceFor(main, mainPath), [])
  const page = pageOf({ root, named, configs, files: all, read: shown })
  if (page === undefined) {
    const schemes = shown.loads.filter((load) => load.kind === 'url').flatMap((load) => load.values).map((value) => SCHEME.exec(value)?.[1]?.toLowerCase())
    const own = shown.served.find((one) => schemes.includes(one.scheme))
    if (own !== undefined) found.servedOver = own
    else if (shown.remote) found.remote = true
  }
  return withPage(found, root, configs, scripts, pkg, files, page)
}

/** The command that builds the page and packages nothing, made from the config that writes it, for an app whose only build script packages it. */
function ownBuild (pkg: Fields, producers: readonly Config[]): string | undefined {
  for (const { tool, file, outDir, runsIn } of producers) {
    if (!/^[\w./@+-]+$/.test(file)) continue
    if (tool === 'vite' && hasDependency(pkg, 'vite')) return ['vite build', ...(runsIn === undefined ? [] : [runsIn]), ...(USUAL_CONFIG.vite.test(file) ? [] : ['--config', file]), ...(outDir === undefined ? [] : ['--base', './', '--outDir', outDir])].join(' ')
    if (tool === 'bundle' && hasDependency(pkg, 'electron-vite')) return ['electron-vite build', ...(USUAL_CONFIG.bundle.test(file) ? [] : ['--config', file])].join(' ')
  }
  return undefined
}

/** `found` with its page, and the build and start of that page. */
function withPage (found: Found, root: string, configs: readonly Config[], scripts: Readonly<Record<string, string>>, pkg: Fields, files: readonly string[], chosen: PageFound | undefined): Found {
  const page = chosen?.page
  const producers = page === undefined ? [] : configs.filter((config) => config.pages.includes(page))
  const reader = scriptsReader(root, scripts)
  // With no config that writes the page, the configs that build main or the preload are what the build runs.
  const buildsPreload = (config: Config): boolean => found.preload !== undefined && (config.entries.some((entry) => entry.source === found.preload?.path) || config.builtDirOf?.(found.preload.path) !== undefined)
  const builders = producers.length > 0 ? producers : configs.filter((config) => builtFrom([config], found.named) !== undefined || buildsPreload(config))
  const manager = managerOf(root, pkg, files)
  const build = reader.build(builders)
  const made = build === undefined ? ownBuild(pkg, producers) : undefined
  // A config that starts Electron as it serves is never run as it is.
  const script = reader.start(producers.filter((config) => config.tool !== 'tsc' && config.startsApp !== true))
  const live = script === undefined ? liveStart(root, pkg, producers) : undefined
  const start = script === undefined ? (live === undefined ? undefined : { ...live, made: true }) : { command: runScript(manager, script.name), address: script.address }
  return {
    ...found,
    ...(chosen === undefined ? {} : { page: chosen.page, pageBy: chosen }),
    pageBuilt: page !== undefined && (producers.length > 0 || !isFile(join(root, page))),
    ...(build !== undefined ? { build: runScript(manager, build) } : made === undefined ? {} : { build: made }),
    ...(start === undefined ? {} : { start })
  }
}
