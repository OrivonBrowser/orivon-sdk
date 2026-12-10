// What detection read of each file, kept between runs in `detect.json` of the project's cache folder. A file's record holds
// its size, its time, the hash of its bytes, what each reading of it gave and the constants it exports. A file whose
// size and time are its record's is not read again, unless its time is so close to when the cache was written that an
// edit could have left both as they were (`RACY_MS`, the coarsest step of a file system's clock); any other file is read,
// and a record whose hash differs is a new file's. A cache that another build of the SDK wrote (its version, the code of
// this folder, or the TypeScript that parses) is not read at all. A cache that cannot be read or written is no cache.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isFields } from '../findings.ts'
import { SDK_VERSION } from '../version.ts'
import type { FileScan } from './scan.ts'
import type { Literal } from './types.ts'

export const CACHE_FILE = 'detect.json'
const RACY_MS = 2000

/** What one reading of a file gave, and what that reading depended on beyond the file's bytes. */
export interface Kept {
  scan: FileScan
  /** Each bare name of a built-in the reading asked about, and whether it meant a package. */
  asked: [string, boolean][]
  /** Each file whose constants the reading read, from the project folder, and the hash of its bytes then. */
  deps: [string, string][]
}

interface FileRecord {
  size: number
  mtimeMs: number
  hash: string
  /** By the reading: the side the file's code runs on, and whether it is read as a package's. */
  readings?: Record<string, Kept>
  exports?: Record<string, Literal>
}

interface CacheText { version: string, written: number, files: Record<string, FileRecord> }

export interface DetectionCache {
  /** The hash of the bytes of `file` (or of `given`, its text where the caller holds it), read only when the cache cannot answer; undefined for a file that cannot be read. */
  hashOf (file: string, given?: string): string | undefined
  /** The text of `file`, read at most once a run. */
  textOf (file: string, given?: string): string
  /** What the `reading` of `file` gave, when the file is as it was read and `valid` holds of what the reading depended on. */
  kept (file: string, reading: string, given: string | undefined, valid: (kept: Kept) => boolean): FileScan | undefined
  keep (file: string, reading: string, given: string | undefined, kept: Kept): void
  /** The constants `file` exports, and the hash of the bytes they were read from. */
  exportsOf (file: string, read: (text: string) => ReadonlyMap<string, Literal>): { exports: ReadonlyMap<string, Literal>, hash: string }
  /** The files this run read. */
  readonly read: readonly string[]
  /** Writes the records of the files this run looked at, when any changed. */
  save (): void
}

let version: string | undefined

/** This build of the SDK, as a cache names it: its version, the code that reads a file, and the TypeScript that parses one. */
export function cacheVersion (): string {
  if (version === undefined) {
    const here = dirname(fileURLToPath(import.meta.url))
    const typescript = createRequire(import.meta.url)('typescript') as { version: string }
    const digest = createHash('sha256').update(SDK_VERSION).update('\0').update(typescript.version)
    const files = readdirSync(here, { withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name).sort()
    for (const name of files) digest.update('\0').update(name).update('\0').update(readFileSync(join(here, name)))
    version = digest.digest('hex').slice(0, 32)
  }
  return version
}

const hashBytes = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('base64url')

/** `file` removed where it can be: a folder the cache could not write may not take a removal either. */
function removed (file: string): void {
  try {
    rmSync(file, { force: true })
  } catch {
    return undefined
  }
}

function loaded (file: string): CacheText | undefined {
  try {
    const found: unknown = JSON.parse(readFileSync(file, 'utf8'))
    if (!isFields(found) || found['version'] !== cacheVersion() || typeof found['written'] !== 'number' || !isFields(found['files'])) return undefined
    return found as unknown as CacheText
  } catch {
    return undefined
  }
}

/** The cache kept in `folder` for the project in `dir`; with no folder, one that keeps nothing. */
export function openCache (folder: string | undefined, dir: string): DetectionCache {
  const file = folder === undefined ? undefined : join(folder, CACHE_FILE)
  const before = file === undefined ? undefined : loaded(file)
  const records = new Map(Object.entries(before?.files ?? {}))
  const fresh = new Map<string, FileRecord>()
  const texts = new Map<string, string>()
  const read: string[] = []
  let changed = before === undefined
  const keyOf = (path: string): string => relative(dir, path).split(sep).join('/')

  const hashOf = (path: string, given?: string): string | undefined => {
    const key = keyOf(path)
    const seen = fresh.get(key)
    if (seen !== undefined) return seen.hash
    const record = records.get(key)
    if (given !== undefined) {
      const hash = hashBytes(given)
      texts.set(key, given)
      fresh.set(key, record?.hash === hash ? record : { size: -1, mtimeMs: -1, hash })
      changed ||= record?.hash !== hash
      return hash
    }
    const stat = statSync(path, { throwIfNoEntry: false })
    if (stat === undefined) return undefined
    if (record !== undefined && record.size === stat.size && record.mtimeMs === stat.mtimeMs && stat.mtimeMs < (before?.written ?? 0) - RACY_MS) {
      fresh.set(key, record)
      return record.hash
    }
    const bytes = readFileSync(path)
    read.push(path)
    texts.set(key, bytes.toString('utf8'))
    const hash = hashBytes(bytes)
    fresh.set(key, record?.hash === hash ? { ...record, size: stat.size, mtimeMs: stat.mtimeMs } : { size: stat.size, mtimeMs: stat.mtimeMs, hash })
    changed = true
    return hash
  }

  const textOf = (path: string, given?: string): string => {
    if (given !== undefined) return given
    const key = keyOf(path)
    hashOf(path)
    let text = texts.get(key)
    if (text === undefined) {
      text = readFileSync(path, 'utf8')
      read.push(path)
      texts.set(key, text)
    }
    return text
  }

  const exported = new Map<string, ReadonlyMap<string, Literal>>()

  return {
    hashOf,
    textOf,
    read,
    kept (path, reading, given, valid) {
      if (hashOf(path, given) === undefined) return undefined
      const kept = fresh.get(keyOf(path))?.readings?.[reading]
      return kept !== undefined && valid(kept) ? kept.scan : undefined
    },
    keep (path, reading, given, kept) {
      const hash = hashOf(path, given)
      const record = fresh.get(keyOf(path))
      if (hash === undefined || record === undefined) return
      fresh.set(keyOf(path), { ...record, readings: { ...record.readings, [reading]: kept } })
      changed = true
    },
    exportsOf (path, readExports) {
      const key = keyOf(path)
      const hash = hashOf(path) ?? ''
      let exports = exported.get(key)
      if (exports === undefined) {
        const record = fresh.get(key)
        exports = record?.exports === undefined ? readExports(textOf(path)) : new Map(Object.entries(record.exports))
        if (record !== undefined && record.exports === undefined) {
          fresh.set(key, { ...record, exports: Object.fromEntries(exports) })
          changed = true
        }
        exported.set(key, exports)
      }
      return { exports, hash }
    },
    save () {
      if (file === undefined || folder === undefined || (!changed && fresh.size === records.size)) return
      const text: CacheText = { version: cacheVersion(), written: Date.now(), files: Object.fromEntries(fresh) }
      const temporary = join(folder, `${CACHE_FILE}.${String(process.pid)}.tmp`)
      try {
        mkdirSync(folder, { recursive: true })
        writeFileSync(temporary, JSON.stringify(text))
        renameSync(temporary, file)
      } catch {
        removed(temporary)
      }
    }
  }
}

/** A path from the project folder, as the cache keeps it, made absolute again. */
export const fromKey = (dir: string, key: string): string => resolve(dir, key)
