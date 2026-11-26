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

/** What a request came to: the file that answers it and, when that is not the file the path names, why; a move; or a refusal. */
export type Answer =
  | { status: 200, file: BundleFile, type: string, why: 'file' | 'root' | 'route' }
  | { status: 302, location: string, type: string, file: BundleFile }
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
  if ('redirectTo' in resolved) {
    const entry = held.files.get(resolved.redirectTo)
    return entry === undefined ? { status: 404, reason: words.previewGone } : { status: 302, location: resolved.redirectTo, type: contentTypeFor(resolved.redirectTo), file: entry }
  }
  const file = held.files.get(resolved.canonicalPath)
  if (file === undefined) return { status: 404, reason: words.previewGone }
  const requested = new URL(url).pathname
  const why = requested === resolved.canonicalPath ? 'file' : requested === '/' ? 'root' : 'route'
  return { status: 200, file, type: contentTypeFor(resolved.canonicalPath), why }
}
