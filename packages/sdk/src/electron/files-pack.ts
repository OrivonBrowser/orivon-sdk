// The files an Electron app reads by path while it runs (`electron.files`), packed beside the bundles for the boot to write
// under the app's folder at its first start. The format is the shim's (`FilesIndex`, `boot-config.ts`): the files in the order
// of their paths, their bytes joined and cut into parts of at most `FILES_PART_BYTES`, and an index that says where each file
// lies. Each part and the index are named by the hash of their bytes, as every file of `orivon-electron/` is, so the same
// files give the same names, and an index of one build never meets the parts of another. A file's path in the index is its
// path from the folder that holds `orivon.json`, which is the app's folder at run time: the boot writes it there.
import { createHash } from 'node:crypto'
import { closeSync, existsSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import type { Stats } from 'node:fs'
import { join, posix, relative, sep } from 'node:path'
import { hint, problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Project } from '../project.ts'
import * as words from '../words.ts'
import { ELECTRON_FOLDER } from './app.ts'
import type { AutoFiles } from './auto-files.ts'
import type { BootConfig, FilesIndex, PackedFile } from './boot-config.ts'

/** The most bytes one part holds: 32 MiB, the shim's `FILES_PART_BYTES`. */
export const FILES_PART_BYTES = 32 * 1024 * 1024
/** How many files the boot writes in a second at an app's first start, as the shim measured it: each write is one call the browser paces. */
export const FIRST_START_WRITES_PER_SECOND = 80
/** A first start that writes for longer than this, in seconds, is said as a warning. */
export const SLOW_FIRST_START_SECONDS = 10

const HASH_LENGTH = 8
/** Hex digits of the stamp. */
const STAMP_LENGTH = 16
/** How much of a file is read at once. */
const READ_BYTES = 1024 * 1024

export interface PackedFiles {
  /** What the boot config names: the index and its stamp; `null` for an app that lists no files, and when there is a problem. */
  files: BootConfig['files']
  /** The index and each part, from the site's root. */
  written: string[]
  /** Of every level: what was packed is said as a hint. */
  findings: Finding[]
}

interface Listed {
  /** From the folder that holds `orivon.json`, with `/` for every separator. */
  path: string
  absolute: string
  /** Packed in place of what the file holds. */
  bytes?: Buffer
}

const sha256 = (bytes: string | Buffer): string => createHash('sha256').update(bytes).digest('hex')
const posixOf = (path: string): string => path.split(sep).join('/')
const isInside = (folder: string, path: string): boolean => path === folder || path.startsWith(`${folder}${sep}`)

function realOf (path: string): string | undefined {
  try {
    return realpathSync(path)
  } catch {
    return undefined
  }
}

/**
 * The files below the entries of `electron.files`, each once, by path; or what stops one from being packed: an entry that leads
 * outside the project or is not there, one in a folder the SDK writes, a link, something that is no file, a name with a backslash.
 * A listed folder that holds a folder the SDK writes (the out folder, `.orivon`) is packed without it.
 */
function listedFiles (project: Project, entries: readonly string[]): { found: Listed[], findings: Finding[] } {
  const root = realOf(project.dir) ?? project.dir
  const own = [project.outDir, project.stateDir]
  const found = new Map<string, string>()
  const findings: Finding[] = []
  const unreadable = (path: string, error: unknown): void => { findings.push(problem(path, words.electronFilesUnreadable((error as Error).message))) }

  const visit = (absolute: string): void => {
    const path = posixOf(relative(project.dir, absolute))
    let stat: Stats
    try {
      stat = lstatSync(absolute)
    } catch (error) {
      unreadable(path, error)
      return
    }
    if (stat.isSymbolicLink()) findings.push(problem(path, words.electronFilesLink))
    else if (stat.isDirectory()) {
      let names: string[]
      try {
        names = readdirSync(absolute).sort()
      } catch (error) {
        unreadable(path, error)
        return
      }
      for (const name of names) if (!own.includes(join(absolute, name))) visit(join(absolute, name))
    } else if (!stat.isFile()) findings.push(problem(path, words.electronFilesSpecial))
    else if (path.includes('\\')) findings.push(problem(path, words.electronFilesName))
    else found.set(path, absolute)
  }

  for (const entry of entries) {
    const tidy = posix.normalize(entry).replace(/\/+$/, '')
    const absolute = join(project.dir, tidy)
    const exists = (() => {
      try {
        return lstatSync(absolute) !== undefined
      } catch {
        return false
      }
    })()
    const real = realOf(absolute)
    const ownFolder = own.find((folder) => isInside(folder, absolute))
    if (tidy === '..' || tidy.startsWith('../')) findings.push(problem(words.PROJECT_FILE, words.electronFilesOutside(entry)))
    else if (!exists) findings.push(problem(words.PROJECT_FILE, words.electronFilesMissing(entry, project.settings.electron?.build)))
    else if (real !== undefined && !isInside(root, real)) findings.push(problem(words.PROJECT_FILE, words.electronFilesOutside(entry)))
    else if (ownFolder !== undefined) findings.push(problem(words.PROJECT_FILE, words.electronFilesOwn(entry, posixOf(relative(project.dir, ownFolder)))))
    else visit(absolute)
  }
  return { found: [...found].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)).map(([path, absolute]) => ({ path, absolute })), findings }
}

/** Writes `bytes` at `path` below `outDir` unless a file of that name is there: each name carries the hash of its bytes. */
function place (outDir: string, path: string, bytes: string | Buffer): void {
  if (existsSync(join(outDir, path))) return
  mkdirSync(join(outDir, ELECTRON_FOLDER), { recursive: true })
  writeFileSync(join(outDir, path), bytes)
}

/** The files read in order, their bytes cut into parts written below `outDir`, and the index written beside them; or the file that could not be read. */
function pack (found: readonly Listed[], outDir: string, partBytes: number): { index: string, stamp: string, parts: FilesIndex['parts'], files: PackedFile[] } | { unread: Finding } {
  const parts: FilesIndex['parts'] = []
  let held: Buffer[] = []
  let heldBytes = 0
  const cut = (): void => {
    if (heldBytes === 0) return
    const bytes = Buffer.concat(held, heldBytes)
    const url = `${ELECTRON_FOLDER}/files-${String(parts.length)}.${sha256(bytes).slice(0, HASH_LENGTH)}.bin`
    place(outDir, url, bytes)
    parts.push({ url, size: bytes.length })
    held = []
    heldBytes = 0
  }
  const add = (bytes: Buffer): void => {
    for (let at = 0; at < bytes.length;) {
      const taken = Math.min(partBytes - heldBytes, bytes.length - at)
      held.push(Buffer.from(bytes.subarray(at, at + taken)))
      heldBytes += taken
      at += taken
      if (heldBytes === partBytes) cut()
    }
  }

  const files: PackedFile[] = []
  const chunk = Buffer.allocUnsafe(READ_BYTES)
  for (const file of found) {
    const hash = createHash('sha256')
    let size = 0
    if (file.bytes !== undefined) {
      add(file.bytes)
      files.push({ path: file.path, size: file.bytes.length, hash: sha256(file.bytes), part: 0, offset: 0 })
      continue
    }
    let handle: number
    try {
      handle = openSync(file.absolute, 'r')
    } catch (error) {
      return { unread: problem(file.path, words.electronFilesUnreadable((error as Error).message)) }
    }
    try {
      for (let read = readSync(handle, chunk); read > 0; read = readSync(handle, chunk)) {
        hash.update(chunk.subarray(0, read))
        add(chunk.subarray(0, read))
        size += read
      }
    } catch (error) {
      return { unread: problem(file.path, words.electronFilesUnreadable((error as Error).message)) }
    } finally {
      closeSync(handle)
    }
    files.push({ path: file.path, size, hash: hash.digest('hex'), part: 0, offset: 0 })
  }
  cut()
  // Each file's place: the part that holds its first byte, which for an empty file is where that byte would lie.
  let position = 0
  for (const file of files) {
    file.part = parts.length === 0 ? 0 : Math.min(Math.floor(position / partBytes), parts.length - 1)
    file.offset = position - file.part * partBytes
    position += file.size
  }
  const stamp = sha256(JSON.stringify({ parts, files })).slice(0, STAMP_LENGTH)
  const text = JSON.stringify({ schema: 1, stamp, parts, files } satisfies FilesIndex)
  const index = `${ELECTRON_FOLDER}/files.${sha256(text).slice(0, HASH_LENGTH)}.json`
  place(outDir, index, text)
  return { index, stamp, parts, files }
}

/**
 * The files `electron.files` of `project` lists and `auto`, those its code reads (`auto-files.ts`), packed into `<outDir>/orivon-electron/`. An entry that is refused leaves nothing
 * written; a file that cannot be read once packing began leaves its parts unnamed, for the next build to remove. `partBytes` is
 * the most a part holds.
 */
export function packFiles (project: Project, outDir: string, partBytes: number = FILES_PART_BYTES, auto: AutoFiles = { paths: [], findings: [] }): PackedFiles {
  const named = project.settings.electron?.files ?? []
  const entries = [...named, ...auto.paths]
  if (entries.length === 0) return { files: null, written: [], findings: auto.findings }
  const listed = listedFiles(project, entries)
  if (listed.findings.length > 0) return { files: null, written: [], findings: [...auto.findings, ...listed.findings] }
  let packed: ReturnType<typeof pack>
  try {
    const copies = auto.copies ?? {}
    packed = pack(listed.found.map((file) => (copies[file.path] === undefined ? file : { ...file, bytes: Buffer.from(copies[file.path] as string) })), outDir, partBytes)
  } catch (error) {
    return { files: null, written: [], findings: [problem(ELECTRON_FOLDER, words.cannotWrite(ELECTRON_FOLDER, (error as Error).message))] }
  }
  if ('unread' in packed) return { files: null, written: [], findings: [packed.unread] }
  const { index, stamp, parts, files } = packed
  const bytes = files.reduce((sum, file) => sum + file.size, 0)
  const findings = [...auto.findings, hint(words.PROJECT_FILE, words.electronFilesPacked(files.length, bytes, parts.length, named.length > 0))]
  if (files.length > FIRST_START_WRITES_PER_SECOND * SLOW_FIRST_START_SECONDS) findings.push(warning(words.PROJECT_FILE, words.electronFilesSlow(files.length, FIRST_START_WRITES_PER_SECOND)))
  return { files: { index, stamp }, written: [index, ...parts.map((part) => part.url)], findings }
}
