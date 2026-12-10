// Where a project's code starts, by its framework: the files the crawl begins from, each with the role it runs in. A row of
// data for each framework of `frameworks.ts` and each name `orivon.json` takes says which scripts are entries; a page's
// inline script is read in place, the rest of the page blanked so its lines and columns stay the page's own.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { readPage } from '../bundle/page-read.ts'
import { listProject } from '../commands/init-site.ts'
import { detect as frameworkOf } from '../framework-detect.ts'
import { FRAMEWORKS } from '../frameworks.ts'
import type { Project } from '../project.ts'
import type { Use } from './types.ts'

export interface Entry {
  /** Absolute: the module, or the page whose inline scripts `text` holds. */
  file: string
  role: Use['role']
  /** The package the file belongs to, `null` for the project's own. */
  package: string | null
  /** The text to read in place of the file's own. */
  text?: string
}

/**
 * Which scripts start a framework's code: `module-scripts` the module scripts of one page at the project root, as Vite
 * reads its `index.html`; `every-page` every script of every page in the folder that holds the site. `null`: the
 * framework's entries are not read, so detection finds no use in it.
 */
export type EntryRule = { from: 'module-scripts', page: string } | { from: 'every-page' } | null

const VITE: EntryRule = { from: 'module-scripts', page: 'index.html' }
const PAGES: EntryRule = { from: 'every-page' }

export const ENTRY_RULES: Readonly<Record<string, EntryRule>> = {
  vite: VITE,
  react: VITE,
  vue: VITE,
  svelte: VITE,
  plain: PAGES,
  html: PAGES,
  next: null,
  nuxt: null,
  sveltekit: null,
  astro: null,
  'react-router': null,
  gatsby: null,
  angular: null,
  cra: null,
  parcel: null
}

const SKIPPED = new Set(['node_modules'])
const SCRIPT_TYPE = /^(?:module|(?:text|application)\/(?:x-)?(?:java|ecma)script)$/i
const OTHER_HOST = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i

/** The framework `orivon.json` names, else the one the folder shows. */
function frameworkIdOf (project: Project): string | undefined {
  if (project.settings.framework !== undefined) return project.settings.framework
  const found = frameworkOf(listProject(project.dir), project.packageJson ?? {})
  return found === 'unknown' ? undefined : found.id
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
  for (const element of readPage(text).elements) {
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
  if (inline.length > 0) entries.push({ file: page, role: 'page', package: null, text: blankedOutside(text, inline) })
  return entries
}

/** The folder that holds a site of plain pages: `site` of `orivon.json`, else the first of the project and the plain row's folders that has an index page. */
function siteFolder (project: Project): string | undefined {
  if (project.settings.site !== undefined) return join(project.dir, project.settings.site)
  const folders = ['', ...FRAMEWORKS.find((row) => row.id === 'plain')?.site ?? []]
  return folders.map((folder) => join(project.dir, folder)).find((dir) => existsSync(join(dir, 'index.html')))
}

/** The entries of `project`, by its framework's row; none for a framework whose entries are not read. */
export function entriesOf (project: Project): Entry[] {
  const id = frameworkIdOf(project)
  const rule = id === undefined ? null : ENTRY_RULES[id] ?? null
  if (rule === null) return []
  if (rule.from === 'module-scripts') {
    const page = join(project.dir, rule.page)
    return existsSync(page) ? pageEntries(page, project.dir, true) : []
  }
  const site = siteFolder(project)
  return site === undefined ? [] : pagesIn(site).flatMap((page) => pageEntries(page, site, false))
}
