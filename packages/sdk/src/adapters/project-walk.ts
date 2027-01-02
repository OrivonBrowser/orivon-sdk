// Asks one thing of the code a project may run, before a bundler reads it: its own files, and those of the packages it depends on.
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'

const SOURCE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/
const CODE = /\.(?:[cm]?[jt]sx?)$/
/** The most files that are read for one question, the project's and its packages' together. */
const MOST_FILES = 4000

export const real = (file: string): string => {
  try {
    return realpathSync(file)
  } catch {
    return file
  }
}

/** The text of `file`, nothing for one that cannot be read. */
function textOf (file: string): string {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

/** The text of each file of the project in `root`, its packages left out. */
export function * ownCode (root: string): Generator<string> {
  let left = MOST_FILES
  for (const file of filesOf(root, SOURCE, true)) {
    if (left-- <= 0) return
    yield textOf(file)
  }
}

interface Manifest {
  dependencies?: Record<string, unknown>
}

function manifestOf (folder: string): Manifest {
  try {
    return JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as Manifest
  } catch {
    return {}
  }
}

/** The folder `name` is installed in, as Node looks for it from `from`. */
function installed (from: string, name: string): string | undefined {
  for (let folder = from; ; folder = dirname(folder)) {
    const candidate = join(folder, 'node_modules', name)
    if (existsSync(join(candidate, 'package.json'))) return real(candidate)
    if (dirname(folder) === folder) return undefined
  }
}

/** The files under `folder` that `wanted` matches, outside installed packages, dot folders and what a build wrote. */
function * filesOf (folder: string, wanted: RegExp, skipBuilt: boolean): Generator<string> {
  const queue = [folder]
  while (queue.length > 0) {
    const at = queue.shift() as string
    let entries
    // A folder that cannot be listed (another user's data, a dangling link) has no code to ask about.
    try {
      entries = readdirSync(at, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules' || (skipBuilt && entry.name.startsWith('dist'))) continue
      if (entry.isDirectory()) queue.push(join(at, entry.name))
      else if (wanted.test(entry.name)) yield join(at, entry.name)
    }
  }
}

/** The packages the project in `root` depends on whose own code, or that of a package under them, `holds` is true of. */
export function dependenciesWhere (root: string, holds: (code: string) => boolean, named: string): string[] {
  return Object.keys(manifestOf(root).dependencies ?? {}).filter((name) => {
    const folder = name === named || name.startsWith('orivon-') ? undefined : installed(root, name)
    return name === named || (folder !== undefined && somewhere(folder, holds, named))
  })
}

/**
 * Whether `holds` is true of a file of the project in `root`, or of a package it depends on, at any depth; true at once for a
 * project that depends on `named`.
 */
export function somewhere (root: string, holds: (code: string) => boolean, named?: string, own = true): boolean {
  let left = MOST_FILES
  const reads = (folder: string, wanted: RegExp, own: boolean): boolean => {
    for (const file of filesOf(folder, wanted, own)) {
      if (left-- <= 0) return false
      if (holds(textOf(file))) return true
    }
    return false
  }
  if (own && reads(root, SOURCE, true)) return true
  const seen = new Set<string>()
  const queue = [real(root)]
  while (queue.length > 0) {
    const from = queue.shift() as string
    for (const name of Object.keys(manifestOf(from).dependencies ?? {})) {
      if (name === named) return true
      // The SDK and the shim name what they answer in their own code, and run none of it for a project.
      const folder = name.startsWith('orivon-') || name.startsWith('@sqlite.org/') ? undefined : installed(from, name)
      if (folder === undefined || seen.has(folder)) continue
      seen.add(folder)
      if (reads(folder, CODE, false)) return true
      queue.push(folder)
    }
  }
  return false
}
