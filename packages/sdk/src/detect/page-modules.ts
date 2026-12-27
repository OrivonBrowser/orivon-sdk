// The modules of a project that run in the page, which detection starts from. SvelteKit: the files of its routes that it
// loads in the browser (a page, a layout, an error page, and a page's or a layout's universal `load`) and its hooks of the
// page (`src/hooks.client`, and the universal `src/hooks`); never a `+server` endpoint or a `.server` file, which run on the
// server alone. Next: each module of the project that opens with the directive 'use client', the boundary below which Next
// ships code to the page. A server component and what only it imports run at build time, never in the page. Nuxt: every code
// file of the source folder, since Nuxt imports a component, a composable and a plugin by the folder it stands in and not by
// an import, but never a server file (`server/`, a `.server` part), a module, or a test. Astro: every `.astro` file of its
// source folder, whose scripts and hydrated components `astro.ts` reads. Angular: the file each project's build starts from. Create React
// App: `src/index`, the one entry its webpack build has. React Router, Gatsby and Parcel have a file of their own for what they read.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { RELEASE_FOLDER } from '../project-settings.ts'
import type { Project } from '../project.ts'
import { configString } from './config-string.ts'

/** A route file SvelteKit loads in the page: `+page.svelte`, `+layout.ts`, `+page@.svelte`; never `+server.ts` or `+page.server.ts`. */
const ROUTE = /^\+(?:page|layout|error)(?:@[^.]*)?\.(?:svelte|js|ts)$/
const HOOKS = ['hooks.client', 'hooks'].flatMap((name) => [`${name}.ts`, `${name}.js`])
const CODE = /\.(?:[cm]?[jt]s|[jt]sx)$/i
const NUXT_CODE = /\.(?:[cm]?[jt]s|[jt]sx|vue)$/i
/** A file Nuxt runs on the server alone (`Panel.server.vue`), a declaration, or a test: none runs in the page. */
const NOT_IN_PAGE = /\.(?:server|test|spec)\.[^.]+$|\.d\.[cm]?ts$/i
const NUXT_CONFIGS = ['nuxt.config.ts', 'nuxt.config.js', 'nuxt.config.mjs', 'nuxt.config.mts', 'nuxt.config.cjs', 'nuxt.config.cts']
const ASTRO_CONFIGS = ['astro.config.mjs', 'astro.config.ts', 'astro.config.js', 'astro.config.mts', 'astro.config.cjs', 'astro.config.cts']
/** What a Nuxt project that keeps its source at its root holds beside the source: the files and folders of its page. */
const NUXT_ROOT_FILES = /^(?:app|App|error)\.vue$|^app\.config\.[cm]?[jt]s$/
const NUXT_ROOT_FOLDERS = ['pages', 'components', 'composables', 'layouts', 'middleware', 'plugins', 'utils']
/** Where Nuxt 4 keeps code the page and the server share. */
const NUXT_SHARED = 'shared'

/** Every file under `dir`, in order, leaving out `node_modules`, a hidden folder and each folder of `skipped`. */
export function filesUnder (dir: string, skipped: ReadonlySet<string> = new Set()): string[] {
  return readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (!entry.isDirectory()) return entry.isFile() ? [path] : []
    return entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === RELEASE_FOLDER || skipped.has(resolve(path)) ? [] : filesUnder(path, skipped)
  })
}

/** The modules of the SvelteKit project in `dir` that run in the page. */
export function svelteKitModules (dir: string): string[] {
  const routes = join(dir, 'src', 'routes')
  const fromRoutes = existsSync(routes) ? filesUnder(routes).filter((file) => ROUTE.test(basename(file))) : []
  return [...fromRoutes, ...HOOKS.map((name) => join(dir, 'src', name)).filter((file) => existsSync(file))]
}

/** Past the spaces, line breaks and comments at `at`; `lines` false stops at a line break, and the answer then says whether one ends the line. */
function trivia (text: string, at: number, lines: boolean): { at: number, newline: boolean } {
  let index = at
  while (index < text.length) {
    const char = text[index] as string
    if (char === '\n' || char === '\r') {
      if (!lines) return { at: index, newline: true }
      index += 1
    } else if (/\s/.test(char)) {
      index += 1
    } else if (text.startsWith('//', index)) {
      if (!lines) return { at: index, newline: true }
      const end = text.indexOf('\n', index)
      index = end === -1 ? text.length : end
    } else if (text.startsWith('/*', index)) {
      const end = text.indexOf('*/', index + 2)
      if (!lines && text.slice(index, end).includes('\n')) return { at: index, newline: true }
      index = end === -1 ? text.length : end + 2
    } else {
      break
    }
  }
  return { at: index, newline: index >= text.length }
}

/** Whether the module `text` opens with the directive 'use client': a string standing alone as a statement, before any other statement but directives. */
export function opensWithUseClient (text: string): boolean {
  let index = text.startsWith('#!') ? text.indexOf('\n') + 1 : text.charCodeAt(0) === 0xfeff ? 1 : 0
  for (;;) {
    index = trivia(text, index, true).at
    const quote = text[index]
    if (quote !== '"' && quote !== '\'') return false
    const end = text.indexOf(quote, index + 1)
    if (end === -1 || text.slice(index + 1, end).includes('\n')) return false
    const directive = text.slice(index + 1, end)
    const after = trivia(text, end + 1, false)
    if (text[after.at] === ';') index = after.at + 1
    else if (after.newline) index = after.at
    else return false
    if (directive === 'use client') return true
  }
}

/** The modules of the Next project in `dir` that open a 'use client' boundary, leaving out the build's output folders `outputs`. */
export function clientModules (dir: string, outputs: readonly string[]): string[] {
  const skipped = new Set(outputs.map((folder) => resolve(dir, folder)))
  return filesUnder(dir, skipped).filter((file) => {
    if (!CODE.test(file) || file.endsWith('.d.ts')) return false
    const text = readFileSync(file, 'utf8')
    return text.includes('use client') && opensWithUseClient(text)
  })
}

const isFolder = (path: string): boolean => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/** The folder `names` finds a `srcDir` in, from the project folder: the one it sets, else `fallback`. */
const sourceFolder = (project: Project, names: readonly string[], fallback: string): string => {
  const set = configString(project.dir, names, 'srcDir')
  return set === undefined ? fallback : resolve(project.dir, set)
}

/**
 * The modules of the Nuxt project that run in the page. Its source folder is the `srcDir` of nuxt.config when the file writes
 * one, else `app/` where it holds a file, else the project folder. Every code file of the source folder is one, but a server
 * file, a declaration and a test; a project that keeps its source at its root has the pages, components, composables, layouts,
 * middleware, plugins and utils folders, `app.vue`, `error.vue` and `app.config` read, and neither `server/` nor its modules.
 * `shared/`, where Nuxt 4 keeps code the page and the server share, is read too.
 */
export function nuxtModules (project: Project): string[] {
  const app = join(project.dir, 'app')
  const source = sourceFolder(project, NUXT_CONFIGS, isFolder(app) && readdirSync(app).length > 0 ? app : project.dir)
  const own = source === resolve(project.dir)
    ? [...readdirSync(source).filter((name) => NUXT_ROOT_FILES.test(name)).map((name) => join(source, name)), ...NUXT_ROOT_FOLDERS.map((name) => join(source, name)).filter(isFolder).flatMap((folder) => filesUnder(folder))]
    : isFolder(source) ? filesUnder(source) : []
  const shared = join(project.dir, NUXT_SHARED)
  return [...own, ...(isFolder(shared) ? filesUnder(shared) : [])].filter((file) => NUXT_CODE.test(file) && !NOT_IN_PAGE.test(file))
}

/** The `.astro` files of the Astro project: the source folder is the `srcDir` of astro.config when the file writes one, else `src/`. */
export function astroFiles (project: Project): string[] {
  const source = sourceFolder(project, ASTRO_CONFIGS, join(project.dir, 'src'))
  return isFolder(source) ? filesUnder(source).filter((file) => file.endsWith('.astro')) : []
}

/** The entry of one Angular project of angular.json: what its `build` target names as `browser` (the application builder) or `main` (the older one). */
function builtFrom (project: unknown): string | undefined {
  const fields = (value: unknown): Record<string, unknown> | undefined => (typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined)
  const targets = fields(fields(project)?.['architect'] ?? fields(project)?.['targets'])
  const options = fields(fields(targets?.['build'])?.['options'])
  const entry = options?.['browser'] ?? options?.['main']
  return typeof entry === 'string' ? entry : undefined
}

/**
 * The files an Angular project's build starts from: each project of angular.json that names one (`browser`, or the older
 * `main`), as written from the project folder; `src/main.ts` where angular.json is missing, is not JSON or names none. Nothing
 * else of the project is an entry: a file `main.ts` does not reach is not in the page.
 */
export function angularEntries (project: Project): string[] {
  const fallback = join(project.dir, 'src', 'main.ts')
  try {
    const json: unknown = JSON.parse(readFileSync(join(project.dir, 'angular.json'), 'utf8'))
    const projects = typeof json === 'object' && json !== null ? (json as Record<string, unknown>)['projects'] : undefined
    const named = typeof projects === 'object' && projects !== null ? Object.values(projects).flatMap((one) => builtFrom(one) ?? []) : []
    const found = [...new Set(named.map((entry) => resolve(project.dir, entry)))].filter((file) => existsSync(file))
    if (found.length > 0) return found
  } catch {
    // No angular.json, or none that reads: Angular's own default entry stands.
  }
  return existsSync(fallback) ? [fallback] : []
}

/** The extensions react-scripts tries for `src/index`, in its order (`config/paths.js`), leaving out `json`. */
const CRA_EXTENSIONS = ['web.mjs', 'mjs', 'web.js', 'js', 'web.ts', 'ts', 'web.tsx', 'tsx', 'web.jsx', 'jsx']

/** The entry of a Create React App project: the first file of `src/index` that react-scripts' extension order finds. `src/setupProxy.js` runs in the dev server, never in the page. */
export function craEntries (project: Project): string[] {
  const found = CRA_EXTENSIONS.map((extension) => join(project.dir, 'src', `index.${extension}`)).find((file) => existsSync(file))
  return found === undefined ? [] : [found]
}
