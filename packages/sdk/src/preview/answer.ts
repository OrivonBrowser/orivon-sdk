// What an installed site answers for a request path: the browser's own decision (`src/synced/path.ts`) asked over the files of
// the folder as `hash` walks them, and nothing else. The rules are the browser's; this file only says which files the folder
// pins, how the entry is spelled as a path, and what the answer came to, in the words of a response.
import { DDOC_LEAF } from '../bundle/walk.ts'
import type { BundleFile } from '../bundle/walk.ts'
import { canonicalAssetPath } from '../synced/canonical-path.ts'
import { contentTypeFor } from '../synced/content-type.ts'
import { isNavigationRequest, resolveRequestPath } from '../synced/path.ts'
import type { PinRecord } from '../synced/pin.ts'
import * as words from '../words.ts'

/** The folder as an installed site would hold it: its files by canonical path, the pinned set the decision asks, and the entry as a path. */
export interface Held {
  files: ReadonlyMap<string, BundleFile>
  pin: Pick<PinRecord, 'assets'>
  entry: string | null
}

/**
 * What a request came to: the file that answers it and, when that is not the file the path names, why; a move, to the address it names and with the file that
 * address answers with (the entry, or a folder's own index.html), and why; or a refusal.
 */
export type Answer =
  | { status: 200, file: BundleFile, type: string, why: 'file' | 'root' | 'folder' | 'route' }
  | { status: 302, location: string, type: string, file: BundleFile, why: 'entry' | 'folder' }
  | { status: 404, reason: string }

/** Any origin does: the decision reads the path of an address, and an address is the one thing a loopback server has no say in. */
const BASE = 'http://127.0.0.1/'

/** The entry as the browser spells it as a path (`entryCanonicalPath`, which imports a module this package cannot take): the address it names beside the origin, as a canonical path. */
function entryPathOf (entry: string): string | null {
  try {
    return canonicalAssetPath(new URL(entry, BASE).href)
  } catch {
    return null
  }
}

/** The pinned set of a folder is its files but the ddoc, which a bundle never holds; the decision reads the path of each asset and nothing of its leaf, so none is hashed here. */
export function holdSite (files: readonly BundleFile[], entry: unknown): Held {
  const bundled = files.filter((file) => file.canonical !== DDOC_LEAF)
  return {
    files: new Map(bundled.map((file) => [file.canonical, file])),
    pin: { assets: bundled.map((file) => ({ path: file.canonical, leaf: '' })) },
    entry: typeof entry === 'string' ? entryPathOf(entry) : null
  }
}

/**
 * What the browser's decision answers for `url`, the address as written (never as a URL parser tidied it, which would turn a
 * dot segment into a path the browser's own check then accepts) and the `headers` the request came with. May throw for an
 * address no URL parser reads.
 */
export function answerRequest (held: Held, url: string, headers: Headers): Answer {
  const resolved = resolveRequestPath(held.entry, held.pin, url, isNavigationRequest(new Request(BASE, { headers })))
  if (!resolved.ok) return { status: 404, reason: resolved.reason }
  const requested = new URL(url).pathname
  if ('redirectTo' in resolved) {
    const target = resolved.destinationFile ?? resolved.redirectTo
    const file = held.files.get(target)
    return file === undefined ? { status: 404, reason: words.previewGone } : { status: 302, location: resolved.redirectTo, type: contentTypeFor(target), file, why: requested === '/' ? 'entry' : 'folder' }
  }
  const file = held.files.get(resolved.canonicalPath)
  if (file === undefined) return { status: 404, reason: words.previewGone }
  return { status: 200, file, type: contentTypeFor(resolved.canonicalPath), why: whyOf(requested, resolved.canonicalPath) }
}

/** Why `canonical` answers `requested`: its own name, the root, the folder whose index.html it is, or no file at that address (a route, which the entry answers). */
function whyOf (requested: string, canonical: string): 'file' | 'root' | 'folder' | 'route' {
  if (requested === canonical) return 'file'
  if (requested === '/') return 'root'
  return requested.endsWith('/') && canonical === `${requested}index.html` ? 'folder' : 'route'
}

/**
 * How many leading folders of a path `nearerFile` takes off. They are the ones a route puts in front of a page's own files, and a route of eight parts
 * is deeper than any router writes; each costs one decision, so a request that writes thousands of folders costs what one of eight does.
 */
export const NEARER_FOLDERS = 8

/** The paths `nearerFile` asks about for the raw request `target`: it with its first folder taken off, then its first two, and so on, at most `NEARER_FOLDERS` and never past the file's own name. */
export function nearerPaths (target: string): string[] {
  const parts = (target.split(/[?#]/, 1)[0] ?? '').split('/').slice(1)
  const paths: string[] = []
  for (let at = 1; at < parts.length && at <= NEARER_FOLDERS; at += 1) paths.push(parts.slice(at).join('/'))
  return paths
}

/**
 * The file a request for a file below a folder would have been answered with nearer the root: the paths of `nearerPaths`, asked of the same decision;
 * undefined when none is a file, and for a page load, which asks for what it names. A page answered at an address of more than one part (a route)
 * that wrote its own files relative to itself asks for them below that address, and this is the file it meant. `target` is the raw request target.
 */
export function nearerFile (held: Held, target: string, headers: Headers): string | undefined {
  if (isNavigationRequest(new Request(BASE, { headers }))) return undefined
  for (const path of nearerPaths(target)) {
    try {
      const found = answerRequest(held, `${BASE}${path}`, headers)
      if (found.status === 200 && found.why === 'file') return found.file.relative
    } catch {
      return undefined
    }
  }
  return undefined
}
