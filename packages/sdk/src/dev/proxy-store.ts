// The files a fitted page names, kept in memory under their paths from the site's root. A path carries the hash of its text, so it
// never changes meaning and nothing needs invalidating: only the size is bounded, by a count and by the bytes held. The oldest
// path goes first, a path is as new as the last page that named it, and the files of the page just given are never the ones dropped.
// The files of a page that another site's page opened are kept apart, in a small store of their own: a navigation is all that page may
// ask, and it asks as many as it likes, so its pages must not be what pushes out the files of the pages the developer opened.
import type { PageFile } from '../bundle/page.ts'
import type { Asker } from '../host-guard.ts'

/** Past a few hundred, a page open for long and reloaded from the browser's history still finds its files. */
export const MAX_FILES = 512
export const MAX_BYTES = 8 * 1024 * 1024

/** A page of another site that is open is one page with a few files; this is room for several of them, and no more. */
export const MAX_FOREIGN_FILES = 32
export const MAX_FOREIGN_BYTES = 1024 * 1024

export interface Limits {
  files: number
  bytes: number
}

export interface FileStore {
  /** The files one page names, which are now the newest. */
  keep: (files: readonly PageFile[]) => void
  get: (path: string) => Buffer | undefined
  size: () => Limits
}

export function createFileStore (limits: Limits = { files: MAX_FILES, bytes: MAX_BYTES }): FileStore {
  /** Oldest first: a Map iterates in the order its keys were inserted. */
  const held = new Map<string, Buffer>()
  let bytes = 0
  return {
    keep (files) {
      for (const file of files) {
        const before = held.get(file.path)
        if (before !== undefined) {
          bytes -= before.length
          held.delete(file.path)
        }
        const text = Buffer.from(file.text, 'utf8')
        held.set(file.path, text)
        bytes += text.length
      }
      const newest = new Set(files.map((file) => file.path))
      for (const [path, text] of held) {
        if ((held.size <= limits.files && bytes <= limits.bytes) || newest.has(path)) break
        bytes -= text.length
        held.delete(path)
      }
    },
    get: (path) => held.get(path),
    size: () => ({ files: held.size, bytes })
  }
}

export interface StoreLimits {
  /** For the files of every page that no other site's page opened. */
  own: Limits
  /** For the files of a page that another site's page opened. */
  another: Limits
}

export interface Stores {
  /** The files one page names, kept in the store of whoever asked for the page. */
  keep: (files: readonly PageFile[], asker: Asker) => void
  /** A file of either store, the developer's first. */
  get: (path: string) => Buffer | undefined
}

export function createStores (limits: StoreLimits = { own: { files: MAX_FILES, bytes: MAX_BYTES }, another: { files: MAX_FOREIGN_FILES, bytes: MAX_FOREIGN_BYTES } }): Stores {
  const own = createFileStore(limits.own)
  const another = createFileStore(limits.another)
  return {
    keep: (files, asker) => { (asker === 'another' ? another : own).keep(files) },
    get: (path) => own.get(path) ?? another.get(path)
  }
}
