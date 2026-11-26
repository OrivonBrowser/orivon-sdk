// The files a fitted page names, kept in memory under their paths from the site's root. A path carries the hash of its text, so it
// never changes meaning and nothing needs invalidating: only the size is bounded, by a count and by the bytes held. The oldest
// path goes first, a path is as new as the last page that named it, and the files of the page just given are never the ones dropped.
import type { PageFile } from '../bundle/page.ts'

/** Past a few hundred, a page open for long and reloaded from the browser's history still finds its files. */
export const MAX_FILES = 512
export const MAX_BYTES = 8 * 1024 * 1024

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
