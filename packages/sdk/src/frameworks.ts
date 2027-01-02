// The frameworks `init` knows: how each is detected, the commands and folders that build and serve it, what makes it write a
// static site, what makes the site open under a path as well, what makes two builds of one source print the same `Bundle` line
// where they do not (found by building each twice), and its routing caveat, as the framework's own documentation gives them.
// A row is printed and written to the project file, never applied: `init` edits no file the framework owns. `{project}` and
// `{entry}` in a command or a folder are filled by `init` from the project (angular.json, and the entry page a bundler is given).
import * as words from './words.ts'

/** What shows a project uses a framework: a dependency of package.json, or a file at the project root (a name ending in a dot stands for any extension). */
export type Detector = { dependency: string } | { file: string }

export interface Framework {
  id: string
  name: string
  /** Any one of these detects it. Rows are tried in table order, so a more specific framework comes before the one it is built on. */
  detect: readonly Detector[]
  /** The row applies only to a package.json with no script of this name: a project that has a build script and no known framework is asked about, not taken for plain HTML. */
  unlessScript?: string
  /** The command that makes the site and the folder it writes; none for a site that is files already. */
  build?: { command: string, output: string }
  /** The command that serves the site while it is edited, and the address it answers at by default. */
  dev?: { command: string, url: string }
  /** The folder the framework copies as it is into its output; none when it has no such folder. */
  publicDir?: string
  /** Folders of the project that may hold a site that is files already (a row without `build`). */
  site?: readonly string[]
  /** What a developer must do so the framework writes a static site at all, as a clause, which `init` prints; none for a framework that writes one by default. */
  staticSite?: string
  /** What makes two builds of the same source print the same `Bundle` line, as a clause, which `init` prints; none for a framework whose builds were seen to repeat as they come. */
  repeatable?: string
  /** What makes the site open under a path (a gateway's `/ipfs/<cid>/`) as well, with what was seen it costs, as a clause: the frameworks page holds it, `init` does not print it, and no row's command applies it. */
  underPath: string
  /** The one caveat about pages and routes, as a clause. */
  routing: string
  /** True when every fact printed or written for the row was checked against the framework's current documentation or by building a project with it. */
  confirmed: boolean
}

/** Where a site of plain pages keeps them, from the project's folder: there, or in one of these. */
export const SITE_FOLDERS = ['site', 'public', 'www', 'docs'] as const

export const FRAMEWORKS: readonly Framework[] = [
  {
    id: 'next',
    name: 'Next.js',
    detect: [{ dependency: 'next' }, { file: 'next.config.' }],
    build: { command: 'next build', output: 'out' },
    dev: { command: 'next dev', url: 'http://localhost:3000' },
    publicDir: 'public',
    staticSite: words.fwNextStatic,
    repeatable: words.fwNextRepeatable,
    underPath: words.fwNextPath,
    routing: words.fwNextRouting,
    confirmed: true
  },
  {
    id: 'nuxt',
    name: 'Nuxt',
    detect: [{ dependency: 'nuxt' }, { file: 'nuxt.config.' }],
    build: { command: 'nuxt generate', output: '.output/public' },
    dev: { command: 'nuxt dev', url: 'http://localhost:3000' },
    publicDir: 'public',
    staticSite: words.fwNuxtStatic,
    repeatable: words.fwNuxtRepeatable,
    underPath: words.fwNuxtPath,
    routing: words.fwNuxtRouting,
    confirmed: true
  },
  {
    id: 'sveltekit',
    name: 'SvelteKit',
    detect: [{ dependency: '@sveltejs/kit' }],
    build: { command: 'vite build', output: 'build' },
    dev: { command: 'vite dev', url: 'http://localhost:5173' },
    publicDir: 'static',
    staticSite: words.fwSveltekitStatic,
    repeatable: words.fwSveltekitRepeatable,
    underPath: words.fwSveltekitPath,
    routing: words.fwSveltekitRouting,
    confirmed: true
  },
  {
    id: 'astro',
    name: 'Astro',
    detect: [{ dependency: 'astro' }, { file: 'astro.config.' }],
    build: { command: 'astro build', output: 'dist' },
    dev: { command: 'astro dev', url: 'http://localhost:4321' },
    publicDir: 'public',
    underPath: words.fwAstroPath,
    routing: words.fwAstroRouting,
    confirmed: true
  },
  {
    id: 'react-router',
    name: 'React Router',
    detect: [{ dependency: '@react-router/dev' }, { file: 'react-router.config.' }],
    build: { command: 'react-router build', output: 'build/client' },
    dev: { command: 'react-router dev', url: 'http://localhost:5173' },
    publicDir: 'public',
    staticSite: words.fwReactRouterStatic,
    underPath: words.fwReactRouterPath,
    routing: words.fwReactRouterRouting,
    confirmed: true
  },
  {
    id: 'gatsby',
    name: 'Gatsby',
    detect: [{ dependency: 'gatsby' }, { file: 'gatsby-config.' }],
    build: { command: 'gatsby build', output: 'public' },
    dev: { command: 'gatsby develop', url: 'http://localhost:8000' },
    publicDir: 'static',
    underPath: words.fwGatsbyPath,
    routing: words.fwGatsbyRouting,
    confirmed: false
  },
  {
    id: 'angular',
    name: 'Angular',
    detect: [{ file: 'angular.json' }, { dependency: '@angular/core' }],
    build: { command: 'ng build', output: 'dist/{project}/browser' },
    dev: { command: 'ng serve', url: 'http://localhost:4200' },
    publicDir: 'public',
    underPath: words.fwAngularPath,
    routing: words.fwAngularRouting,
    confirmed: false
  },
  {
    id: 'cra',
    name: 'Create React App',
    detect: [{ dependency: 'react-scripts' }],
    build: { command: 'react-scripts build', output: 'build' },
    dev: { command: 'react-scripts start', url: 'http://localhost:3000' },
    publicDir: 'public',
    underPath: words.fwCraPath,
    routing: words.fwCraRouting,
    confirmed: true
  },
  {
    id: 'parcel',
    name: 'Parcel',
    detect: [{ dependency: 'parcel' }],
    build: { command: 'parcel build {entry}', output: 'dist' },
    dev: { command: 'parcel serve {entry}', url: 'http://localhost:1234' },
    underPath: words.fwParcelPath,
    routing: words.fwParcelRouting,
    confirmed: true
  },
  {
    id: 'vite',
    name: 'Vite',
    detect: [{ dependency: 'vite' }, { file: 'vite.config.' }],
    build: { command: 'vite build', output: 'dist' },
    dev: { command: 'vite', url: 'http://localhost:5173' },
    publicDir: 'public',
    underPath: words.fwVitePath,
    routing: words.fwViteRouting,
    confirmed: true
  },
  {
    id: 'plain',
    name: 'plain HTML',
    detect: [{ file: 'index.html' }, ...SITE_FOLDERS.map((folder) => ({ file: `${folder}/index.html` }))],
    unlessScript: 'build',
    site: SITE_FOLDERS,
    underPath: words.fwPlainPath,
    routing: words.fwPlainRouting,
    confirmed: true
  }
]
