// The code of an Electron app's project that its desktop side is made of: what `electron.main`, `electron.preload` and
// `electron.processes` name, the file `package.json` starts the app from, and the project's own files each of those imports, as
// detection's crawl reads them. Each reaches the tab as a bundle of `orivon-electron/`, so a copy among the files of the site is
// one no page asks for: the pages of an app leave them out where no page names, imports or writes one
// (`adapters/static-pages.ts`). A page `electron.page` lists is never one of them, and neither is a file of `electron.files`: a
// page may fetch one by an address it puts together as it runs, which nothing here can read, so each stays a file of the site
// as well as a packed one.
import { existsSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { crawl } from '../detect/crawl.ts'
import type { Entry } from '../detect/entries.ts'
import { projectResolver } from '../detect/resolve.ts'
import type { ElectronSettings, Project } from '../project.ts'
import { layoutOf } from './app.ts'

function isFile (path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** The file `package.json`'s `main` starts the app from, as Node finds it: as written, with `.js`, or as the index of a folder. */
function packagedMain (project: Project): string | undefined {
  const written = project.packageJson?.['main']
  if (typeof written !== 'string' || written === '') return undefined
  const at = join(project.dir, written)
  return [at, `${at}.js`, join(at, 'index.js')].find(isFile)
}

/** Whether the file at an absolute path is of the desktop side of the Electron app `electron` of `project`. */
export function desktopFiles (project: Project, electron: ElectronSettings): (file: string) => boolean {
  const fromProject = (file: string): string => relative(project.dir, file).split(sep).join('/')
  const at = (path: string): string => join(project.dir, path)
  const source = (file: string, role: Entry['role']): Entry[] => (existsSync(file) ? [{ file, role, package: null }] : [])
  const packaged = packagedMain(project)
  const sources = [
    ...source(at(electron.main), 'main'),
    ...(electron.preload === undefined ? [] : source(at(electron.preload), 'preload')),
    ...(electron.processes ?? []).flatMap((path) => source(at(path), 'process')),
    ...(packaged === undefined ? [] : source(packaged, 'main'))
  ]
  let imported: readonly string[] = []
  try {
    imported = crawl(sources, { dir: project.dir, resolver: projectResolver(project.dir), packages: false }).files
  } catch {
    // A project the crawl cannot read leaves its imported files in the site: a file too many costs bytes, one too few a page.
  }
  const named = new Set([...sources.map((entry) => fromProject(entry.file)), ...imported])
  const layout = layoutOf(electron)
  const pages = new Set(layout.pages.map((page) => (layout.folder === '' ? page.path : `${layout.folder}/${page.path}`)))
  return (file) => {
    const path = fromProject(file)
    return !pages.has(path) && named.has(path)
  }
}
