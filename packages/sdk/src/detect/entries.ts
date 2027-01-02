// Where a project's code starts, by its framework: the files the crawl begins from, each with the role it runs in. A row of
// data for each framework of `frameworks.ts` and each name `orivon.json` takes says which files are entries: a page's
// scripts (a page's inline script is read in place, the rest of the page blanked so its lines and columns stay the page's
// own, and its `<webview>` tags are uses of their own), SvelteKit's routes, or the modules under Next's 'use client'
// boundary (`page-modules.ts`), Nuxt's source folder, Astro's `.astro` files, Angular's main file and Create React App's
// `src/index` (`page-modules.ts`), React Router's route modules (`react-router.ts`), Gatsby's `src/` (`gatsby.ts`) and the files
// Parcel's build starts from (`parcel.ts`). A project whose routes or entry file detection would have to run to know is named,
// with where it is written. An Electron app (an `electron` block in orivon.json) starts from its main process, its preload and
// each of its processes, each run as Node, and from the scripts of each page it lists, as the app's build has written them.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { RELEASE_FOLDER } from '../project-settings.ts'
import { readPage } from '../bundle/page-read.ts'
import { layoutOf } from '../electron/app.ts'
import { FRAMEWORKS } from '../frameworks.ts'
import { frameworkOf } from '../project.ts'
import type { ElectronSettings, Project } from '../project.ts'
import { gatsbySources } from './gatsby.ts'
import { angularEntries, astroFiles, clientModules, craEntries, nuxtModules, svelteKitModules } from './page-modules.ts'
import { parcelSources } from './parcel.ts'
import { reactRouterSources } from './react-router.ts'
import type { ModuleText } from './route-exports.ts'
import type { ScannedUse } from './scan.ts'
import type { Use } from './types.ts'

export interface Entry {
  /** Absolute: the module, or the page whose inline scripts `text` holds. */
  file: string
  role: Use['role']
  /** The package the file belongs to, `null` for the project's own. */
  package: string | null
  /** The text to read in place of the file's own. */
  text?: string
  /** Uses the page's own markup holds: its `<webview>` tags. */
  markup?: ScannedUse[]
}

/** The entries of a project, and the warning for a project whose routes or entry detection does not read, with where it is written. */
export interface Entries { entries: Entry[], unread?: { text: string, file: string, line: number } }

/**
 * Which files start a framework's code: `module-scripts` the module scripts of one page at the project root, as Vite
 * reads its `index.html`; `every-page` every script of every page in the folder that holds the site; `routes` SvelteKit's
 * routes and hooks that run in the page; `client-boundary` each module of the project that opens with 'use client'; `nuxt` every
 * code file of Nuxt's source folder that is not a server file; `astro` every `.astro` file of its source folder; `angular` the
 * file angular.json says each project is built from; `react-router` its root, client entry and the route modules its routes file
 * names; `gatsby` every code file of `src/` that runs in the page; `cra` `src/index`; `parcel` the files its build is given.
 */
export type EntryRule = { from: 'module-scripts', page: string } | { from: 'every-page' } | { from: 'routes' } | { from: 'client-boundary' } | { from: 'nuxt' } | { from: 'astro' } | { from: 'angular' } | { from: 'react-router' } | { from: 'gatsby' } | { from: 'cra' } | { from: 'parcel' }

const VITE: EntryRule = { from: 'module-scripts', page: 'index.html' }
const PAGES: EntryRule = { from: 'every-page' }

export const ENTRY_RULES: Readonly<Record<string, EntryRule>> = {
  vite: VITE,
  react: VITE,
  vue: VITE,
  svelte: VITE,
  plain: PAGES,
  html: PAGES,
  next: { from: 'client-boundary' },
  sveltekit: { from: 'routes' },
  nuxt: { from: 'nuxt' },
  astro: { from: 'astro' },
  angular: { from: 'angular' },
  'react-router': { from: 'react-router' },
  gatsby: { from: 'gatsby' },
  cra: { from: 'cra' },
  parcel: { from: 'parcel' }
}

const SKIPPED = new Set(['node_modules', RELEASE_FOLDER])
const SCRIPT_TYPE = /^(?:module|(?:text|application)\/(?:x-)?(?:java|ecma)script)$/i
const OTHER_HOST = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i

/** The framework whose entries are read: the one `frameworkOf` gives, which decides how `start` and `build` make the project, and `html` for a project that names a folder of files in `site`. */
export const entriesFrameworkOf = (project: Project): string | undefined => frameworkOf(project) ?? (project.settings.site === undefined ? undefined : 'html')

/** The line of `text` that first holds `needle`, from 1; 1 when none does. */
export const lineOf = (text: string, needle: string): number => Math.max(1, text.split('\n').findIndex((line) => line.includes(needle)) + 1)

/** Line and column, from 1, of `offset` in `text`. */
export function placeIn (text: string, offset: number): { line: number, column: number } {
  const before = text.slice(0, offset).split('\n')
  return { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 }
}

/** Every page under `dir`, skipping node_modules and hidden folders. */
function pagesIn (dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((entry) => {
    if (entry.isDirectory()) return entry.name.startsWith('.') || SKIPPED.has(entry.name) ? [] : pagesIn(join(dir, entry.name))
    return entry.name.endsWith('.html') ? [join(dir, entry.name)] : []
  })
}

/** `text` with everything outside `spans` turned to spaces, its line breaks kept. */
export function blankedOutside (text: string, spans: readonly { start: number, end: number }[]): string {
  let out = ''
  let at = 0
  for (const span of spans) {
    out += text.slice(at, span.start).replace(/[^\r\n]/g, ' ') + text.slice(span.start, span.end)
    at = span.end
  }
  return out + text.slice(at).replace(/[^\r\n]/g, ' ')
}

/** The entries of one page: each script file it loads from the site, and its inline scripts read in place. `root` is where an address that starts with `/` begins. */
function pageEntries (page: string, root: string, modulesOnly: boolean): Entry[] {
  const text = readFileSync(page, 'utf8').replace(/^\uFEFF/, '')
  const entries: Entry[] = []
  const inline: { start: number, end: number }[] = []
  const markup: ScannedUse[] = []
  for (const element of readPage(text).elements) {
    if (element.name === 'webview' && element.open !== undefined) markup.push({ module: 'web', member: 'webview', args: [element.attrs.get('src') ?? null], ...placeIn(text, element.open.start) })
    const type = element.attrs.get('type')?.trim() ?? ''
    if (element.name !== 'script' || !element.html || (modulesOnly ? type.toLowerCase() !== 'module' : type !== '' && !SCRIPT_TYPE.test(type))) continue
    const src = element.attrs.get('src')
    if (src === undefined) {
      if (element.open !== undefined) inline.push({ start: element.open.end, end: element.close?.start ?? text.length })
      continue
    }
    const path = src.trim().split(/[?#]/)[0] ?? ''
    if (path === '' || OTHER_HOST.test(path)) continue
    const file = path.startsWith('/') ? join(root, path) : join(dirname(page), path)
    if (existsSync(file)) entries.push({ file, role: 'page', package: null })
  }
  if (inline.length > 0 || markup.length > 0) entries.push({ file: page, role: 'page', package: null, text: blankedOutside(text, inline), ...(markup.length > 0 ? { markup } : {}) })
  return entries
}

/** The folder that holds a site of plain pages: `site` of `orivon.json`, else the first of the project and the plain row's folders that has an index page. */
export function siteFolder (project: Project): string | undefined {
  if (project.settings.site !== undefined) return join(project.dir, project.settings.site)
  const folders = ['', ...FRAMEWORKS.find((row) => row.id === 'plain')?.site ?? []]
  return folders.map((folder) => join(project.dir, folder)).find((dir) => existsSync(join(dir, 'index.html')))
}

/** The entries of an Electron app: main, the preload and each process, then every script of each page there is yet; `/` in a page's address is the site's root, the folder of the first page. */
export function electronEntries (project: Project, electron: ElectronSettings): Entry[] {
  const at = (path: string): string => join(project.dir, path)
  const source = (path: string, role: Use['role']): Entry[] => (existsSync(at(path)) ? [{ file: at(path), role, package: null }] : [])
  const root = at(layoutOf(electron).folder)
  return [
    ...source(electron.main, 'main'),
    ...(electron.preload === undefined ? [] : source(electron.preload, 'preload')),
    ...(electron.processes ?? []).flatMap((path) => source(path, 'process')),
    ...(typeof electron.page === 'string' ? [electron.page] : electron.page).map(at).filter((page) => existsSync(page)).flatMap((page) => pageEntries(page, root, false))
  ]
}

/** The entries of `project`: an Electron app's, else by its framework's row; none for a framework whose entries are not read, which is then named. */
export function entriesOf (project: Project): Entries {
  const electron = project.settings.electron
  // An Electron app whose orivon.json names its framework as well is the project `init --desktop` writes. Its page is built with
  // each Node module asked for when the page runs, so the built script names none: what the page uses is read from its source too.
  if (electron !== undefined && project.settings.framework === undefined) return { entries: electronEntries(project, electron) }
  const own = sourceEntries(project)
  return electron === undefined ? own : { ...own, entries: [...electronEntries(project, electron), ...own.entries] }
}

/** The entries of a project by its framework's row. */
function sourceEntries (project: Project): Entries {
  const id = entriesFrameworkOf(project)
  const rule = id === undefined ? undefined : ENTRY_RULES[id]
  if (rule === undefined) return { entries: [] }
  if (rule.from === 'module-scripts') {
    const page = join(project.dir, rule.page)
    return { entries: existsSync(page) ? pageEntries(page, project.dir, true) : [] }
  }
  const inPage = (file: string): Entry => ({ file, role: 'page', package: null })
  if (rule.from === 'routes') return { entries: svelteKitModules(project.dir).map(inPage) }
  if (rule.from === 'nuxt') return { entries: nuxtModules(project).map(inPage) }
  if (rule.from === 'astro') return { entries: astroFiles(project).map(inPage) }
  if (rule.from === 'angular') return { entries: angularEntries(project).map(inPage) }
  if (rule.from === 'cra') return { entries: craEntries(project).map(inPage) }
  const ofModules = (modules: readonly ModuleText[]): Entry[] => modules.map(({ file, text }) => ({ ...inPage(file), ...(text === undefined ? {} : { text }) }))
  if (rule.from === 'gatsby') return { entries: ofModules(gatsbySources(project)) }
  if (rule.from === 'react-router') {
    const found = reactRouterSources(project)
    return 'unread' in found ? { entries: [], unread: found.unread } : { entries: ofModules(found.modules) }
  }
  if (rule.from === 'parcel') {
    const found = parcelSources(project)
    if ('unread' in found) return { entries: [], unread: found.unread }
    return { entries: [...found.pages.flatMap((page) => pageEntries(page, project.dir, false)), ...found.scripts.map(inPage)] }
  }
  if (rule.from === 'client-boundary') {
    const output = project.settings.build?.output ?? FRAMEWORKS.find((framework) => framework.id === id)?.build?.output
    return { entries: clientModules(project.dir, [project.outDir, ...(output === undefined ? [] : [join(project.dir, output)])]).map(inPage) }
  }
  const site = siteFolder(project)
  return { entries: site === undefined ? [] : pagesIn(site).flatMap((page) => pageEntries(page, site, false)) }
}
