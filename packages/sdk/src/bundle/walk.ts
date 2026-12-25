// The files of the site folder that make up a bundle, each with the canonical path the browser requests it at. Nothing
// here hashes: the browser's own hash (src/synced/) does, over what this lists.
import { lstatSync, readdirSync } from 'node:fs'
import type { Stats } from 'node:fs'
import { join } from 'node:path'
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { DDOC_PATH, MANIFEST_PATH, PLUGINS_FOLDER } from '../site.ts'
import { MAX_ASSET_BYTES, MAX_BUNDLE_BYTES } from '../synced/bundle-hash.ts'
import { MAX_BUNDLE_ENTRIES, collisionKey, isValidCanonicalPath } from '../synced/canonical-path.ts'
import * as words from '../words.ts'

export interface BundleFile {
  /** Relative to the site folder, with `/` for every separator. */
  relative: string
  /** The path a request carries: `/` first, with `%`, `?`, `#` and whatever a URL parser escapes percent-encoded. */
  canonical: string
  absolute: string
  size: number
}

export interface Walked {
  /** Sorted by canonical path in unsigned byte order. */
  files: BundleFile[]
  problems: Finding[]
}

/** The leaf the browser never counts: a root cannot describe the file that holds it. */
export const DDOC_LEAF = `/${DDOC_PATH}`
const WELL_KNOWN = '.well-known'
/** What the recipe escapes by hand: the three characters a URL parser would read as syntax. */
const ESCAPED = /[%?#]/g

const byBytes = (left: string, right: string): number => Buffer.compare(Buffer.from(left), Buffer.from(right))

/** A name that starts with a dot is left out, except the `.well-known` folder at the top of the site. */
const hidden = (parent: string, name: string, isFolder: boolean): boolean => name.startsWith('.') && !(isFolder && parent === '' && name === WELL_KNOWN)

/** Whether the file at `relative` is part of a bundle: none of its folders or its own name is left out. */
export function isBundled (relative: string): boolean {
  const parts = relative.split('/')
  return parts.every((part, index) => !hidden(parts.slice(0, index).join('/'), part, index < parts.length - 1))
}

/** The canonical path a file at `relative` is requested at, or why it has none. */
export function canonicalOf (relative: string): { path: string } | { why: string } {
  const escaped = relative.split('/').map((part) => part.replace(ESCAPED, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)).join('/')
  let path: string
  try {
    path = new URL(`/${escaped}`, 'https://canonicalisation.invalid').pathname
  } catch {
    return { why: words.notCanonicalPath(`/${relative}`) }
  }
  let decoded: string | undefined
  try {
    decoded = decodeURIComponent(path)
  } catch {
    decoded = undefined
  }
  if (decoded !== `/${relative}`) return { why: words.rewrittenByUrlParser }
  return isValidCanonicalPath(path) ? { path } : { why: words.notCanonicalPath(path) }
}

type Found = Omit<BundleFile, 'canonical'>

function collect (root: string, parent: string, found: Found[], problems: Finding[]): void {
  let names: string[]
  try {
    names = readdirSync(join(root, parent)).sort(byBytes)
  } catch (error) {
    problems.push(problem(parent === '' ? '.' : parent, words.walkUnreadable((error as Error).message)))
    return
  }
  for (const name of names) {
    const path = parent === '' ? name : `${parent}/${name}`
    let stat: Stats
    try {
      stat = lstatSync(join(root, path))
    } catch (error) {
      problems.push(problem(path, words.walkUnreadable((error as Error).message)))
      continue
    }
    if (hidden(parent, name, stat.isDirectory())) continue
    if (stat.isSymbolicLink()) problems.push(problem(path, words.walkSymlink))
    else if (stat.isDirectory()) {
      // A plugin's folder of the site may hold one: it is what the plugin gave, served by that path.
      if ((name === 'node_modules' && !path.startsWith(`${PLUGINS_FOLDER}/`)) || (parent === '' && name === 'out')) problems.push(problem(path, words.walkFolder(name)))
      else collect(root, path, found, problems)
    } else if (stat.isFile()) found.push({ relative: path, absolute: join(root, path), size: stat.size })
    else problems.push(problem(path, words.walkSpecial))
  }
}

/** What the browser refuses before it hashes: too many leaves, one asset too large, or a bundle too large. */
function limitProblems (files: readonly BundleFile[]): Finding[] {
  const leaves = files.filter((file) => file.canonical !== DDOC_LEAF)
  const found: Finding[] = []
  if (leaves.length > MAX_BUNDLE_ENTRIES) found.push(problem(MANIFEST_PATH, words.limitEntries(leaves.length, MAX_BUNDLE_ENTRIES)))
  for (const file of leaves) if (file.size > MAX_ASSET_BYTES) found.push(problem(file.relative, words.limitAsset(file.canonical, file.size, MAX_ASSET_BYTES)))
  const total = leaves.reduce((sum, file) => sum + file.size, 0)
  if (total > MAX_BUNDLE_BYTES) found.push(problem(MANIFEST_PATH, words.limitBundle(total, MAX_BUNDLE_BYTES)))
  return found
}

/** The folder at `root`, held to what the browser accepts of a bundle: its names, their collisions and the three limits. */
export function walkSite (root: string): Walked {
  const found: Found[] = []
  const problems: Finding[] = []
  collect(root, '', found, problems)
  const files: BundleFile[] = []
  const seen = new Map<string, string>()
  for (const file of found) {
    const canonical = canonicalOf(file.relative)
    if ('why' in canonical) {
      problems.push(problem(file.relative, words.walkNoCanonical(canonical.why)))
      continue
    }
    const key = collisionKey(canonical.path)
    const earlier = seen.get(key)
    if (earlier !== undefined) problems.push(problem(file.relative, words.walkCollision(earlier, file.relative)))
    seen.set(key, file.relative)
    files.push({ ...file, canonical: canonical.path })
  }
  files.sort((left, right) => byBytes(left.canonical, right.canonical))
  return { files, problems: [...problems, ...limitProblems(files)] }
}
