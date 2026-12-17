// Where a project's code starts, by its framework: the files the crawl begins from, each with the role it runs in. A row of
// data for each framework of `frameworks.ts` and each name `orivon.json` takes says which files are entries: a page's
// scripts (a page's inline script is read in place, the rest of the page blanked so its lines and columns stay the page's
// own, and its `<webview>` tags are uses of their own), SvelteKit's routes, or the modules under Next's 'use client'
// boundary (`page-modules.ts`), Nuxt's source folder, Astro's `.astro` files or Angular's main file (`page-modules.ts`). A
// framework whose entries are not read is named, with where the project names it. An
// Electron app (an `electron` block in orivon.json) starts from its main process, its preload and each of its processes,
// each run as Node, and from the scripts of each page it lists, as the app's build has written them.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { readPage } from '../bundle/page-read.ts'
import { layoutOf } from '../electron/app.ts'
import { FRAMEWORKS } from '../frameworks.ts'
import type { Framework } from '../frameworks.ts'
import { frameworkOf } from '../project.ts'
import type { ElectronSettings, Project } from '../project.ts'
import { angularEntries, astroFiles, clientModules, nuxtModules, svelteKitModules } from './page-modules.ts'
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

/** The entries of a project, and the framework whose entries detection does not read, with where the project names it. */
export interface Entries { entries: Entry[], unread?: { name: string, file: string, line: number } }

/**
 * Which files start a framework's code: `module-scripts` the module scripts of one page at the project root, as Vite
 * reads its `index.html`; `every-page` every script of every page in the folder that holds the site; `routes` SvelteKit's
 * routes and hooks that run in the page; `client-boundary` each module of the project that opens with 'use client'; `nuxt` every
 * code file of Nuxt's source folder that is not a server file; `astro` every `.astro` file of its source folder; `angular` the
 * file angular.json says each project is built from.
 * `null`: the framework's entries are not read, so detection finds no use in it.
 */
export type EntryRule = { from: 'module-scripts', page: string } | { from: 'every-page' } | { from: 'routes' } | { from: 'client-boundary' } | { from: 'nuxt' } | { from: 'astro' } | { from: 'angular' } | null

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
  'react-router': null,
  gatsby: null,
  cra: null,
  parcel: null
}

const SKIPPED = new Set(['node_modules'])
const SCRIPT_TYPE = /^(?:module|(?:text|application)\/(?:x-)?(?:java|ecma)script)$/i
const OTHER_HOST = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i

/** The framework whose entries are read: the one `frameworkOf` gives, which decides how `start` and `build` make the project, and `html` for a project that names a folder of files in `site`. */
const entriesFrameworkOf = (project: Project): string | undefined => frameworkOf(project) ?? (project.settings.site === undefined ? undefined : 'html')

/** The line of `text` that first holds `needle`, from 1; 1 when none does. */
export const lineOf = (text: string, needle: string): number => Math.max(1, text.split('\n').findIndex((line) => line.includes(needle)) + 1)

/** Where the project names `row`: the `framework` of orivon.json, else the line of package.json that names its dependency, else the project file. */
function namedAt (project: Project, row: Framework): { file: string, line: number } {
  const own = project.file === null ? undefined : relative(project.dir, project.file).split(sep).join('/')
  if (project.settings.framework !== undefined && project.file !== null) return { file: own ?? '', line: lineOf(readFileSync(project.file, 'utf8'), '"framework"') }
  const pkg = join(project.dir, 'package.json')
  const text = existsSync(pkg) ? readFileSync(pkg, 'utf8') : ''
  const named = row.detect.flatMap((detector) => ('dependency' in detector ? [`"${detector.dependency}"`] : [])).find((name) => text.includes(name))
  return named === undefined ? { file: own ?? 'package.json', line: 1 } : { file: 'package.json', line: lineOf(text, named) }
}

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
function siteFolder (project: Project): string | undefined {
  if (project.settings.site !== undefined) return join(project.dir, project.settings.site)
  const folders = ['', ...FRAMEWORKS.find((row) => row.id === 'plain')?.site ?? []]
  return folders.map((folder) => join(project.dir, folder)).find((dir) => existsSync(join(dir, 'index.html')))
}

/** The entries of an Electron app: main, the preload and each process, then every script of each page there is yet; `/` in a page's address is the site's root, the folder of the first page. */
function electronEntries (project: Project, electron: ElectronSettings): Entry[] {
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
  const rule = id === undefined ? null : ENTRY_RULES[id] ?? null
  if (rule === null) {
    const row = FRAMEWORKS.find((framework) => framework.id === id)
    return { entries: [], ...(row === undefined ? {} : { unread: { name: row.name, ...namedAt(project, row) } }) }
  }
  if (rule.from === 'module-scripts') {
    const page = join(project.dir, rule.page)
    return { entries: existsSync(page) ? pageEntries(page, project.dir, true) : [] }
  }
  const inPage = (file: string): Entry => ({ file, role: 'page', package: null })
  if (rule.from === 'routes') return { entries: svelteKitModules(project.dir).map(inPage) }
  if (rule.from === 'nuxt') return { entries: nuxtModules(project).map(inPage) }
  if (rule.from === 'astro') return { entries: astroFiles(project).map(inPage) }
  if (rule.from === 'angular') return { entries: angularEntries(project).map(inPage) }
  if (rule.from === 'client-boundary') {
    const output = project.settings.build?.output ?? FRAMEWORKS.find((framework) => framework.id === id)?.build?.output
    return { entries: clientModules(project.dir, [project.outDir, ...(output === undefined ? [] : [join(project.dir, output)])]).map(inPage) }
  }
  const site = siteFolder(project)
  return { entries: site === undefined ? [] : pagesIn(site).flatMap((page) => pageEntries(page, site, false)) }
}
