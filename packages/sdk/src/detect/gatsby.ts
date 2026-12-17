// The modules of a Gatsby project that run in the page: every code file of `src/` (Gatsby reads a page of `src/pages` and a
// template by their place, not by an import), `gatsby-browser` of the project and of each local plugin. Left out: `gatsby-config`,
// `gatsby-node` and `gatsby-ssr`, which run while the site is built or on the server; `src/api/`, whose files are Gatsby
// Functions that run on a server; `src/html`, the document the build writes; a test, a story and a declaration. A page and a
// template are read as Gatsby's build has them: it takes out their `getServerData` and `config`, and what only they used.
import { existsSync, readdirSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import type { Project } from '../project.ts'
import { filesUnder } from './page-modules.ts'
import { moduleWithout } from './route-exports.ts'
import type { ModuleText } from './route-exports.ts'

const CODE = /\.(?:[cm]?[jt]s|[jt]sx)$/i
/** A file that is never in the page: a test, a story, a Cypress spec or a declaration. */
const NOT_IN_PAGE = /\.(?:test|spec|cy|stories)\.[^.]+$|\.d\.[cm]?ts$/i
const FOLDERS_NOT_IN_PAGE = [`${sep}__tests__${sep}`, `${sep}__mocks__${sep}`]
const BROWSER = ['gatsby-browser.js', 'gatsby-browser.jsx', 'gatsby-browser.ts', 'gatsby-browser.tsx']
/** The exports Gatsby takes out of a page's and a template's client build. */
const SERVER_EXPORTS = ['getServerData', 'config']

/** The modules of the Gatsby project that run in the page. */
export function gatsbySources (project: Project): ModuleText[] {
  const src = join(project.dir, 'src')
  const own = existsSync(src) ? filesUnder(src, new Set([resolve(src, 'api')])) : []
  const kept = own.filter((file) => CODE.test(file) && !NOT_IN_PAGE.test(file) && !FOLDERS_NOT_IN_PAGE.some((folder) => file.includes(folder)) && !/^html\.[^.]+$/.test(file.slice(src.length + 1)))
  const pageLike = (file: string): boolean => [join(src, 'pages', sep), join(src, 'templates', sep)].some((folder) => file.startsWith(folder))
  const plugins = join(project.dir, 'plugins')
  const folders = [project.dir, ...(existsSync(plugins) ? readdirSync(plugins, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => join(plugins, entry.name)) : [])]
  const browser = folders.flatMap((folder) => BROWSER.map((name) => join(folder, name)).filter((file) => existsSync(file)))
  return [...kept.map((file) => (pageLike(file) ? moduleWithout(file, SERVER_EXPORTS) : { file })), ...browser.map((file) => ({ file }))]
}
