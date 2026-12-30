// What is dropped on the canvas. A file or folder of the person's is given to the program as it is (own-files.ts), where the
// browser hands out a handle. Elsewhere files are copied among the program's files and stay there: a copy may be the
// person's only one, so each day's go into a folder of their own.

import { mkdir, writeFile } from 'node:fs/promises'

export const DROP_FOLDER = '/orivon/app/drop'
export const MOST_DROPPED = 256 * 1024 * 1024
export const MOST_FILES = 100

export type Store = (path: string, bytes: Uint8Array) => Promise<void>

export const appStore: Store = async (path, bytes) => {
  await mkdir(path.slice(0, path.lastIndexOf('/')), { recursive: true })
  // Never over a file of an earlier visit, which the person may have worked on since.
  await writeFile(path, bytes, { flag: 'wx' })
}

const bytesOf = (text: string): number => new TextEncoder().encode(text).length

/** A file name holds 255 bytes of UTF-8: a longer one loses characters before its ending, room left for ` (2)`. */
function fitted (name: string): string {
  if (bytesOf(name) <= 240) return name
  const dot = name.lastIndexOf('.')
  const ending = dot > 0 && bytesOf(name.slice(dot)) <= 32 ? name.slice(dot) : ''
  const kept = [...name.slice(0, name.length - ending.length)]
  while (kept.length > 0 && bytesOf(kept.join('') + ending) > 240) kept.pop()
  return kept.join('') + ending
}

/** A name a file may have in the drop folder: no path in it, never `.` or `..`. */
export function safeName (name: string, taken: ReadonlySet<string>): string {
  const plain = fitted(name.replace(/[/\\\0-\x1f]/g, '_').replace(/^\.+/, '_')) || 'file'
  if (!taken.has(plain)) return plain
  const dot = plain.lastIndexOf('.')
  for (let n = 2; ; n++) {
    const next = dot > 0 ? `${plain.slice(0, dot)} (${n})${plain.slice(dot)}` : `${plain} (${n})`
    if (!taken.has(next)) return next
  }
}

/** The person's day, as `2027-01-09`. */
const dayOf = (date: Date): string => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

export async function storeDropped (files: readonly File[], store: Store, taken: Set<string>, now: Date = new Date()): Promise<string[]> {
  if (files.length > MOST_FILES) throw new Error(`at most ${MOST_FILES} files at a time`)
  if (files.reduce((sum, file) => sum + file.size, 0) > MOST_DROPPED) throw new Error(`at most ${MOST_DROPPED / 1024 / 1024} MiB at a time`)
  const uris: string[] = []
  const folder = `${DROP_FOLDER}/${dayOf(now)}`
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    let name: string | undefined
    while (name === undefined) {
      const free = safeName(file.name, taken)
      taken.add(free)
      name = await store(`${folder}/${free}`, bytes).then(() => free, (error: { code?: string }) => { if (error.code !== 'EEXIST') throw error; return undefined })
    }
    uris.push(`file://${folder}/${encodeURIComponent(name)}`)
  }
  return uris
}

/** What one drop brought, taken while the event still holds it. */
export interface Dropped {
  /** Text the person dragged, by MIME type. */
  text: Record<string, string>
  files: File[]
  /** As `files`: the person's own file or folder, or nothing where the browser hands out no handle. */
  handles: Promise<object | null>[]
}

export const MOST_TEXT = 4 * 1024 * 1024
const TEXT_TYPES = ['text/plain', 'text/uri-list', 'text/html']

export function taken (data: DataTransfer): Dropped {
  const files: File[] = []
  const handles: Promise<object | null>[] = []
  for (const item of data.items) {
    if (item.kind !== 'file') continue
    const handle = (item as { getAsFileSystemHandle?: () => Promise<object | null> }).getAsFileSystemHandle?.()
    const file = item.getAsFile()
    if (file === null) continue
    files.push(file)
    handles.push(handle?.then((found) => found ?? null, () => null) ?? Promise.resolve(null))
  }
  const text: Record<string, string> = {}
  if (files.length === 0) {
    for (const type of TEXT_TYPES) {
      const value = data.getData(type)
      if (value !== '' && value.length <= MOST_TEXT) text[type] = value
    }
  }
  return { text, files, handles }
}

/** The `file:` address of each: the person's own where there is a handle, a copy otherwise. One that cannot be given leaves the others. */
export async function droppedUris (
  drop: Dropped, own: ((handle: object) => Promise<string>) | undefined, copy: (files: File[]) => Promise<string[]>, refused: (error: unknown) => void = () => {}
): Promise<string[]> {
  const handles = await Promise.all(drop.handles)
  const given = await Promise.allSettled(handles.map(async (handle) => handle === null || own === undefined ? undefined : `file://${(await own(handle)).split('/').map(encodeURIComponent).join('/')}`))
  const rest = drop.files.filter((_, at) => given[at]?.status === 'fulfilled' && given[at].value === undefined)
  const copies = rest.length === 0 ? [] : await copy(rest)
  const uris: string[] = []
  const failed: unknown[] = []
  for (const one of given) {
    if (one.status === 'rejected') failed.push(one.reason)
    else uris.push(one.value ?? copies.shift() as string)
  }
  if (uris.length === 0 && failed.length > 0) throw failed[0]
  for (const error of failed) refused(error)
  return uris
}
