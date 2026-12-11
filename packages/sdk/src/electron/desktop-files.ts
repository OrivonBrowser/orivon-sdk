// The files of an Electron app's project that its desktop side is made of: what `electron.main`, `electron.preload`,
// `electron.processes` and `electron.files` name, the file `package.json` starts the app from, and the project's own files each
// of those code files imports, as detection's crawl reads them. Each reaches the tab another way, as a bundle of
// `orivon-electron/` or a file packed for the boot to write under the app's folder, so a copy among the files of the site is
// one no page asks for: the pages of an app leave them out where no page names, imports or writes one
// (`adapters/static-pages.ts`). A page `electron.page` lists is never one of them.
import { existsSync, statSync } from 'node:fs'
import { join, posix, relative, sep } from 'node:path'
import { crawl } from '../detect/crawl.ts'
import type { Entry } from '../detect/entries.ts'
import { projectResolver } from '../detect/resolve.ts'
import type { ElectronSettings, Project } from '../project.ts'
import { layoutOf } from './app.ts'

/** A path of `orivon.json` with its `.` and `..` parts worked out, from the folder of the file; `.` for that folder itself. */
const tidy = (path: string): string => posix.normalize(path).replace(/\/+$/, '') || '.'
const inside = (path: string, folder: string): boolean => folder === '.' || path === folder || path.startsWith(`${folder}/`)
const leaves = (path: string): boolean => path === '..' || path.startsWith('../')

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
  const listed = (electron.files ?? []).map(tidy).filter((path) => !leaves(path))
  const layout = layoutOf(electron)
  const pages = new Set(layout.pages.map((page) => (layout.folder === '' ? page.path : `${layout.folder}/${page.path}`)))
  return (file) => {
    const path = fromProject(file)
    return !pages.has(path) && (named.has(path) || listed.some((folder) => inside(path, folder)))
  }
}
