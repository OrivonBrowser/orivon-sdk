// Where the script of a `fork` is, as the shim finds it: the file of the site that its address names. A path counted from the
// site's root is a file of the folder the site is served from, which is the public folder of a framework that has one (its
// build copies that folder into the site) and the folder of a site of plain pages; a framework's build does not copy a file of
// the project's root, so a path that leads there is not found. A URL beside the code is the file beside the code. The
// address is read as the shim reads it, by its pathname and not its query or hash, and the file is the decoded pathname.
import { statSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { layoutOf } from '../electron/app.ts'
import { FRAMEWORKS } from '../frameworks.ts'
import { VITE_FRAMEWORKS } from '../project.ts'
import type { Project } from '../project.ts'
import { entriesFrameworkOf, siteFolder } from './entries.ts'
import type { ForkScript } from './fork-call.ts'

/** Any origin: the shim joins a path to the site's own, and only the pathname is read. */
const ORIGIN = 'http://site.invalid'
const SCHEME = /^[a-z][a-z0-9+.-]*:/i

/**
 * What the path of a fork leads to: the file, with the address the fork writes for it on the site (from the site's root, as the shim
 * takes it, none for a file the code names beside itself, whose address is the bundler's), or what detection says it cannot read (from
 * the project's folder; the path as written for an address, none for no path).
 */
export type Located = { file: string, address: string | null } | { unread: string | null }

/**
 * The folders a site's own files are served from, which a path counted from the site's root leads into: the folder of an Electron
 * app's pages, the public folder of the framework's row (Vite's for `react`, `vue` and `svelte`), and for a site that is files
 * already the folder that holds them. None where the project says none.
 */
export function siteRoots (project: Project): string[] {
  const electron = project.settings.electron
  const roots = electron === undefined ? [] : [join(project.dir, layoutOf(electron).folder)]
  const id = entriesFrameworkOf(project)
  const row = FRAMEWORKS.find((one) => one.id === (id !== undefined && VITE_FRAMEWORKS.includes(id) ? 'vite' : id))
  if (row?.publicDir !== undefined) return [...roots, join(project.dir, row.publicDir)]
  const site = electron === undefined && row?.build === undefined ? siteFolder(project) : undefined
  return site === undefined ? roots : [...roots, site]
}

function isFile (path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

const fromProject = (dir: string, path: string): string => relative(dir, path).split(sep).join('/')

/** The file the `fork` of `script`, written in `file`, starts: one of the site's roots holds it, or `file`'s own folder does, and the project at `dir` says where it is not. */
export function locate (script: ForkScript, file: string, roots: readonly string[], dir: string): Located {
  const { path } = script
  if (path === null || SCHEME.test(path)) return { unread: path }
  try {
    if (script.from === 'file') {
      const found = fileURLToPath(new URL(path, pathToFileURL(file)))
      return isFile(found) ? { file: found, address: null } : { unread: fromProject(dir, found) }
    }
    if (script.from === 'dirname') {
      const found = join(dirname(file), path)
      const address = fromProject(dir, found)
      return isFile(found) && !address.startsWith('../') ? { file: found, address } : { unread: address }
    }
    const pathname = decodeURIComponent(new URL(path.startsWith('/') ? path : `/${path}`, ORIGIN).pathname)
    const found = roots.map((root) => join(root, pathname)).find(isFile)
    return found === undefined ? { unread: roots[0] === undefined ? pathname : fromProject(dir, join(roots[0], pathname)) } : { file: found, address: pathname.slice(1) }
  } catch {
    return { unread: path }
  }
}
