// A file saved the way `sed -i` and editors that save safely save one: the new text is written to a file beside it, which is then
// moved over it, so the path names a new file.
import { renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

/** Writes `text` to `path` by writing it to a file beside it and moving that file over it. */
export function saveByRename (path: string, text: string): void {
  const beside = join(dirname(path), `.${basename(path)}.saving`)
  writeFileSync(beside, text)
  renameSync(beside, path)
}

/** Settles as `promise` does, or rejects after `ms` milliseconds saying that `what` was never heard. */
export async function within<T> (promise: Promise<T>, what: string, ms = 30_000): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<never>((_resolve, reject) => { timer = setTimeout(() => { reject(new Error(`not heard after ${String(ms)} ms: ${what}`)) }, ms) })
  try {
    return await Promise.race([promise, late])
  } finally {
    clearTimeout(timer)
  }
}
