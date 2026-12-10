// Where an import leads in a package, by the fields a bundler reads in its package.json: `exports` and `imports` with the
// conditions of the side the code runs on, else the entry fields (`browser`, `module`, `main` on a page; `main`, `module`
// in Node), a file named with or without its extension, a folder's index; and, on a page, the swaps of the `browser`
// field, which turn a file of the package or a name it imports into another or into nothing. A package's file is named by
// its real path, as Node and the bundlers read a linked folder, so the packages it imports are found beside it.
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { exportTarget } from '../adapters/package-exports.ts'
import { isFields } from '../findings.ts'

/** The side a file runs on: a page, built as a browser build is, or the Node of an Electron app's main process and preload. */
export type Side = 'browser' | 'node'

export type Resolved =
  | { kind: 'own', file: string }
  /** A file of the package `name`; `null` where the package is not installed or names no file for the import. */
  | { kind: 'package', name: string, file: string | null }
  /** A file or a name the package's `browser` field swaps for nothing. */
  | { kind: 'empty' }
  | { kind: 'missing' }

const CONDITIONS: Readonly<Record<Side, readonly string[]>> = { browser: ['browser', 'module', 'import', 'require'], node: ['node', 'module', 'import', 'require'] }
const ENTRY_FIELDS: Readonly<Record<Side, readonly string[]>> = { browser: ['browser', 'module', 'main'], node: ['main', 'module'] }
const EXTENSIONS = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.mts', '.cts', '.json']
const NODE_MODULES = `${sep}node_modules${sep}`
const MAX_SWAPS = 8

type Fields = Record<string, unknown>

/** `@scope/name` or `name`: the package a bare specifier names. */
export const packageName = (specifier: string): string => specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/')

const isFile = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isFile() === true
const isFolder = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isDirectory() === true
const isRelative = (specifier: string): boolean => specifier === '.' || specifier === '..' || specifier.startsWith('./') || specifier.startsWith('../') || specifier.startsWith('/')

function realOf (file: string): string {
  try {
    return realpathSync(file)
  } catch {
    return file
  }
}

export interface PackageResolver {
  /** Where the bare `specifier` leads from `from`, a file of the project: the package's own swaps of the name are not the project's. */
  resolveName (specifier: string, from: string, side: Side): Resolved
  /** Where `specifier` leads from `from`, a file of a package, its package's swaps and `imports` first. */
  resolveFrom (specifier: string, from: string, side: Side): Resolved
  /** Whether the `browser` field of the package that holds `from` swaps the bare name `specifier` for something else. */
  swapsName (specifier: string, from: string): boolean
}

/** A resolver of packages that reads each package.json once. */
export function packageResolver (): PackageResolver {
  const manifests = new Map<string, Fields | null>()
  const swapLists = new Map<string, ReadonlyMap<string, string | false>>()

  const manifestOf = (dir: string): Fields | null => {
    let found = manifests.get(dir)
    if (found === undefined) {
      try {
        const read: unknown = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
        found = isFields(read) ? read : null
      } catch {
        found = null
      }
      manifests.set(dir, found)
    }
    return found
  }

  const asFile = (path: string): string | undefined => (isFile(path) ? path : EXTENSIONS.map((extension) => path + extension).find(isFile))
  const indexOf = (path: string): string | undefined => EXTENSIONS.map((extension) => join(path, `index${extension}`)).find(isFile)

  /** The file a folder's entry fields name for `side`, else its index. */
  const entryOf = (dir: string, fields: Fields, side: Side): string | undefined => {
    for (const field of ENTRY_FIELDS[side]) {
      const value = fields[field]
      if (typeof value !== 'string' || value === '') continue
      const path = join(dir, value)
      const found = asFile(path) ?? (path === dir ? undefined : indexOf(path))
      if (found !== undefined) return found
    }
    return indexOf(dir)
  }

  /** The file `path` names: itself, with an extension, or a folder's entry or index. */
  const fileAt = (path: string, side: Side): string | undefined => {
    const file = asFile(path)
    if (file !== undefined || !isFolder(path)) return file
    const fields = manifestOf(path)
    return fields === null ? indexOf(path) : entryOf(path, fields, side)
  }

  /** The folder of the package that holds `file`, and its name: the folder below the last node_modules, else the nearest folder whose package.json names it. */
  const packageOf = (file: string): { root: string, name: string } | undefined => {
    const at = file.lastIndexOf(NODE_MODULES)
    if (at !== -1) {
      const rest = file.slice(at + NODE_MODULES.length).split(sep)
      const parts = rest.slice(0, rest[0]?.startsWith('@') === true ? 2 : 1)
      return { root: join(file.slice(0, at + NODE_MODULES.length), ...parts), name: parts.join('/') }
    }
    for (let dir = dirname(file); ; dir = dirname(dir)) {
      const name = manifestOf(dir)?.['name']
      if (typeof name === 'string' && name !== '') return { root: dir, name }
      if (dirname(dir) === dir) return undefined
    }
  }

  /** The swaps of a package's `browser` field: a file of the package by its path, a name by itself. */
  const swapsOf = (root: string): ReadonlyMap<string, string | false> => {
    let swaps = swapLists.get(root)
    if (swaps === undefined) {
      const found = new Map<string, string | false>()
      const browser = manifestOf(root)?.['browser']
      for (const [key, value] of Object.entries(isFields(browser) ? browser : {})) {
        if (value !== false && typeof value !== 'string') continue
        if (!isRelative(key)) found.set(key, value)
        if (isRelative(key) || key.includes('/') || key.includes('.')) {
          const path = join(root, key)
          found.set(asFile(path) ?? path, value)
        }
      }
      swaps = found
      swapLists.set(root, swaps)
    }
    return swaps
  }

  const named = (file: string): Resolved => ({ kind: 'package', name: packageOf(file)?.name ?? basename(dirname(file)), file })

  /** How many swaps for another package are being followed: a package that swaps its own entry for its own name would never end. */
  let following = 0

  /** What `value`, a swap of the package at `root`, leads to: a file of the package or another package. */
  const swappedFor = (value: string | false, root: string, side: Side): Resolved => {
    if (value === false) return { kind: 'empty' }
    if (isRelative(value)) {
      const file = fileAt(join(root, value), side)
      return file === undefined ? { kind: 'missing' } : named(realOf(file))
    }
    if (following > MAX_SWAPS) return { kind: 'missing' }
    following += 1
    try {
      return resolveName(value, join(root, 'package.json'), side)
    } finally {
      following -= 1
    }
  }

  /** `file`, or what the browser field of its package swaps it for on a page; `asked` is the path as the import names it. */
  const swapped = (file: string, side: Side, asked = file): Resolved => {
    const owner = side === 'browser' ? packageOf(file) : undefined
    if (owner === undefined) return named(file)
    const swaps = swapsOf(owner.root)
    const value = swaps.get(file) ?? swaps.get(asked)
    return value === undefined ? named(file) : swappedFor(value, owner.root, side)
  }

  /** The folder of the package `name` where `from` would find it: in a node_modules folder of its folder or of one above it. */
  const folderOf = (name: string, from: string): string | undefined => {
    for (let dir = dirname(from); ; dir = dirname(dir)) {
      if (basename(dir) !== 'node_modules') {
        const candidate = join(dir, 'node_modules', name)
        if (isFolder(candidate)) return candidate
      }
      if (dirname(dir) === dir) return undefined
    }
  }

  function resolveName (specifier: string, from: string, side: Side): Resolved {
    const name = packageName(specifier)
    const dir = folderOf(name, from)
    if (dir === undefined) return { kind: 'package', name, file: null }
    const fields = manifestOf(dir) ?? {}
    const subpath = specifier.slice(name.length)
    let file: string | undefined
    if (fields['exports'] !== undefined && fields['exports'] !== null) {
      const target = exportTarget(fields['exports'], subpath === '' ? '.' : `.${subpath}`, CONDITIONS[side])
      file = target === undefined || !isFile(join(dir, target)) ? undefined : join(dir, target)
    } else {
      file = subpath === '' ? entryOf(dir, fields, side) : fileAt(join(dir, subpath), side)
    }
    return file === undefined ? { kind: 'package', name, file: null } : swapped(realOf(file), side)
  }

  /** An import of the package's own `imports` map (`#name`), read as an exports map is. */
  const importsEntry = (specifier: string, from: string, side: Side): Resolved => {
    const owner = packageOf(from)
    const map = owner === undefined ? undefined : manifestOf(owner.root)?.['imports']
    if (owner === undefined || !isFields(map)) return { kind: 'missing' }
    const paths = Object.fromEntries(Object.entries(map).map(([key, value]) => [`./${key.slice(1)}`, value]))
    const target = exportTarget(paths, `./${specifier.slice(1)}`, CONDITIONS[side])
    if (target === undefined) return { kind: 'missing' }
    if (!isRelative(target)) return resolveName(target, from, side)
    const file = join(owner.root, target)
    return isFile(file) ? swapped(realOf(file), side) : { kind: 'package', name: owner.name, file: null }
  }

  return {
    resolveName,
    resolveFrom (specifier, from, side) {
      if (specifier.startsWith('#')) return importsEntry(specifier, from, side)
      if (isRelative(specifier)) {
        const path = resolve(dirname(from), specifier)
        const file = fileAt(path, side)
        if (file !== undefined) return swapped(realOf(file), side, path)
        const owner = side === 'browser' ? packageOf(from) : undefined
        const value = owner === undefined ? undefined : swapsOf(owner.root).get(path)
        return value === undefined || owner === undefined ? { kind: 'missing' } : swappedFor(value, owner.root, side)
      }
      const owner = side === 'browser' ? packageOf(from) : undefined
      const value = owner === undefined ? undefined : swapsOf(owner.root).get(specifier)
      return value === undefined || owner === undefined ? resolveName(specifier, from, side) : swappedFor(value, owner.root, side)
    },
    swapsName (specifier, from) {
      const owner = packageOf(from)
      return owner !== undefined && swapsOf(owner.root).has(specifier)
    }
  }
}
