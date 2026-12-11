// The workspace a folder belongs to, for `init`: a folder whose package.json lists its packages (`workspaces`, as an array or
// as `{ "packages": [...] }`) or that holds a `pnpm-workspace.yaml`. Its packages are found by their patterns: a name, `*` for
// one folder of any name, `**` for any depth, and a pattern that starts with `!` takes folders out. `init` reads it for two
// things: at the root, the packages that are Electron apps, where the app to port is; in a package, the package manager of the
// workspace, which a package that names none and holds no lock file uses.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { isFields } from '../findings.ts'
import type { Fields } from '../findings.ts'
import { namedManagerOf } from '../project-scripts.ts'
import type { PackageManager } from '../project-scripts.ts'
import { isElectronApp } from './init-electron.ts'

const PNPM_WORKSPACE = 'pnpm-workspace.yaml'
/** How many folders up a package's workspace root is looked for, and how deep `**` reaches. */
const MOST_LEVELS = 8
const SKIPPED = new Set(['node_modules', '.git'])

function readPackageAt (folder: string): Fields | undefined {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))
    return isFields(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

const isFolder = (path: string): boolean => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/** The patterns of the list of `packages:` in the text of a `pnpm-workspace.yaml`, one item to a line. */
function pnpmPatterns (text: string): string[] {
  const patterns: string[] = []
  let inList = false
  for (const line of text.split(/\r?\n/)) {
    if (/^packages\s*:/.test(line)) inList = true
    else if (/^\S/.test(line)) inList = false
    else if (inList) {
      const item = /^\s+-\s*(['"]?)(.+?)\1\s*(?:#.*)?$/.exec(line)
      if (item?.[2] !== undefined) patterns.push(item[2])
    }
  }
  return patterns
}

/** The patterns of the packages of the workspace whose root is `folder`, with its package.json `pkg`; undefined for a folder that is no workspace root. */
function patternsOf (folder: string, pkg: Fields | undefined): string[] | undefined {
  const listed = pkg?.['workspaces']
  const named = Array.isArray(listed) ? listed : isFields(listed) && Array.isArray(listed['packages']) ? listed['packages'] : undefined
  if (named !== undefined) return named.filter((one): one is string => typeof one === 'string')
  try {
    return pnpmPatterns(readFileSync(join(folder, PNPM_WORKSPACE), 'utf8'))
  } catch {
    return undefined
  }
}

const tidy = (pattern: string): string[] => pattern.replace(/^\.\//, '').replace(/\/+$/, '').split('/').filter((part) => part !== '' && part !== '.')

/** Whether the segment `name` matches the segment `part` of a pattern, where `*` stands for any run of letters. */
const segmentMatches = (part: string, name: string): boolean =>
  new RegExp(`^${part.split('*').map((text) => text.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`).test(name)

/** Whether `path`, segments from the workspace root, matches `parts`, a pattern's segments. */
function matches (parts: readonly string[], path: readonly string[]): boolean {
  const [first, ...rest] = parts
  if (first === undefined) return path.length === 0
  if (first === '**') return matches(rest, path) || (path.length > 0 && matches(parts, path.slice(1)))
  return path[0] !== undefined && segmentMatches(first, path[0]) && matches(rest, path.slice(1))
}

/** The folders under `root` that `parts` names, from `root`, as segments. */
function expand (root: string, parts: readonly string[], at: readonly string[] = []): string[][] {
  const [first, ...rest] = parts
  if (first === undefined) return [[...at]]
  if (at.length > MOST_LEVELS) return []
  if (!first.includes('*')) return isFolder(join(root, ...at, first)) ? expand(root, rest, [...at, first]) : []
  let names: string[]
  try {
    names = readdirSync(join(root, ...at), { withFileTypes: true }).filter((entry) => entry.isDirectory() && !SKIPPED.has(entry.name)).map((entry) => entry.name).sort()
  } catch {
    return []
  }
  if (first === '**') return [...expand(root, rest, at), ...names.flatMap((name) => expand(root, parts, [...at, name]))]
  return names.filter((name) => segmentMatches(first, name)).flatMap((name) => expand(root, rest, [...at, name]))
}

/** The packages of the workspace whose root is `root`, with its package.json `pkg`, as folders from `root` with `/`; none for a folder that is no workspace root. */
function packagesOf (root: string, pkg: Fields | undefined): string[] {
  const patterns = patternsOf(root, pkg) ?? []
  const left = patterns.filter((pattern) => pattern.startsWith('!')).map((pattern) => tidy(pattern.slice(1)))
  const found = patterns.filter((pattern) => !pattern.startsWith('!')).flatMap((pattern) => expand(root, tidy(pattern)))
  return [...new Set(found.filter((path) => path.length > 0 && !left.some((parts) => matches(parts, path))).map((path) => path.join('/')))].sort()
}

/** The packages of the workspace at `root` (package.json `pkg`) that are Electron apps, as folders from `root`; none when it is no workspace root. */
export function electronPackagesOf (root: string, pkg: Fields | undefined): string[] {
  return packagesOf(root, pkg).filter((folder) => {
    const found = readPackageAt(join(root, folder))
    return found !== undefined && isElectronApp(found)
  })
}

/** The root of the workspace whose packages hold the folder `dir`, with its package.json; undefined when no folder above it is one. */
function workspaceAbove (dir: string): { root: string, pkg: Fields | undefined } | undefined {
  let at = dir
  for (let level = 0; level < MOST_LEVELS && dirname(at) !== at; level += 1) {
    at = dirname(at)
    const pkg = readPackageAt(at)
    const patterns = patternsOf(at, pkg)
    if (patterns === undefined) continue
    const path = relative(at, dir).split(sep)
    const inside = patterns.some((pattern) => !pattern.startsWith('!') && matches(tidy(pattern), path))
    const left = patterns.some((pattern) => pattern.startsWith('!') && matches(tidy(pattern.slice(1)), path))
    return inside && !left ? { root: at, pkg } : undefined
  }
  return undefined
}

/**
 * The package manager of the project at `dir` (package.json `pkg`, the names `files` to one folder deep): the one it names or
 * whose lock file it holds, else the one its workspace's root names or holds the lock file of, else npm.
 */
export function managerOf (dir: string, pkg: Fields, files: readonly string[]): PackageManager {
  const own = namedManagerOf(pkg, files)
  if (own !== undefined) return own
  const workspace = workspaceAbove(dir)
  if (workspace === undefined) return 'npm'
  let names: string[] = []
  try {
    names = readdirSync(workspace.root)
  } catch {
    // A root that cannot be listed shows no lock file.
  }
  return namedManagerOf(workspace.pkg ?? {}, names) ?? 'npm'
}
