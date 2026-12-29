// Which of a project's listed packages say they are plugins, read from the disk with nothing of them run, and the folder of
// pages one of them offers a project that has no page of its own.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { isFields } from '../findings.ts'
import type { Fields } from '../findings.ts'
import type { Project } from '../project.ts'
import { linuxPlugin } from '../linux/plugin.ts'
import { linuxPages } from '../linux/pages.ts'

/** The lists of package.json a plugin may be named in. */
const LISTS = ['dependencies', 'devDependencies', 'optionalDependencies']

/** A package that says it is a plugin: what is known before it is loaded. */
export interface InstalledPlugin {
  name: string
  version: string
  /** The package's folder. */
  dir: string
  /** What `orivon.plugin` of its package.json holds, as written. */
  module: unknown
  /** What `orivon.pages` of its package.json holds, as written. */
  pages?: unknown
  /** What `orivon.init` of its package.json holds, as written. */
  init?: unknown
  /** What orivon.json writes for it: `false` leaves it out. */
  options: Readonly<Record<string, unknown>> | false
}

function packageAt (file: string): Fields | undefined {
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
    return isFields(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

/** The folder of the package `name` as Node finds it from `from`, by its package.json on the disk. */
function packageDir (name: string, from: string): { dir: string, manifest: Fields } | undefined {
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    const found = packageAt(join(dir, 'node_modules', ...name.split('/'), 'package.json'))
    if (found !== undefined) return { dir: join(dir, 'node_modules', ...name.split('/')), manifest: found }
    if (dirname(dir) === dir) return undefined
  }
}

/** The names `package.json` lists: each list in the order the file has them, the names of one sorted, a name once. */
export function listedNames (packageJson: Record<string, unknown> | null): string[] {
  const names = Object.entries(packageJson ?? {}).flatMap(([key, value]) => (LISTS.includes(key) && isFields(value) ? Object.keys(value).sort() : []))
  return [...new Set(names)].filter((name) => /^(?:@[^/]+\/)?[^/@.][^/]*$/.test(name))
}

/** Every listed package that says it is a plugin, with what orivon.json writes for it, then the display of a `linux` block. */
export function installedPlugins (project: Project): InstalledPlugin[] {
  const listed = listedNames(project.packageJson).flatMap((name) => {
    const found = packageDir(name, project.dir)
    const orivon = found?.manifest['orivon']
    if (found === undefined || !isFields(orivon) || orivon['plugin'] === undefined) return []
    const written = project.settings.plugins?.[name]
    return [{ name, version: String(found.manifest['version'] ?? ''), dir: found.dir, module: orivon['plugin'], pages: orivon['pages'], init: orivon['init'], options: written ?? {} }]
  })
  const linux = linuxPlugin(project)
  return linux === undefined ? listed : [...listed, linux]
}

/** The folders, from a project's, in which a page of its own would stand. */
const PAGE_FOLDERS = ['', 'site', 'public', 'www', 'docs']

/**
 * The folder of pages that serves a project which has none: that of the first plugin whose package.json names one below
 * it as `orivon.pages`. Undefined for a project with a page, or one that says in orivon.json what its site is.
 */
export function pluginPages (project: Project): string | undefined {
  const { settings } = project
  if (settings.site !== undefined || settings.electron !== undefined || settings.build !== undefined) return undefined
  // A program's own folder may hold pages that are its documents: only one at the root is a site's.
  const folders = settings.linux === undefined ? PAGE_FOLDERS : ['']
  if (folders.some((folder) => existsSync(join(project.dir, folder, 'index.html')))) return undefined
  if (settings.linux !== undefined) return linuxPages(project)
  for (const plugin of installedPlugins(project)) {
    if (plugin.options === false || typeof plugin.pages !== 'string') continue
    const dir = resolve(plugin.dir, plugin.pages)
    if (dir.startsWith(resolve(plugin.dir) + sep) && existsSync(join(dir, 'index.html')) && statSync(join(dir, 'index.html')).isFile()) return dir
  }
  return undefined
}
