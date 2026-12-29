// `start` builds the program again when its sources change: one build at a time, and only where a source file's bytes differ
// from what the last build was given, so that a build that writes a file it is made of does not run again for ever.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import { watchTree } from '../watch-tree.ts'
import type { TreeWatch } from '../watch-tree.ts'

/** How long the sources are quiet after an edit before they are built. */
const QUIET_MS = 300
/** What a build reads: C, C++ and their headers, build files, and the data a toolkit compiles in. */
const EXTENSIONS = new Set(['.c', '.cc', '.cpp', '.cxx', '.h', '.hh', '.hpp', '.hxx', '.inc', '.m', '.mm', '.s', '.S', '.asm', '.pro', '.pri', '.cmake', '.build', '.mk', '.am', '.ac', '.in', '.ui', '.qrc', '.qml', '.blp', '.vala', '.glsl', '.vert', '.frag', '.comp', '.xml', '.css'])
const NAMES = new Set(['Makefile', 'makefile', 'GNUmakefile', 'CMakeLists.txt', 'meson.build', 'meson_options.txt', 'meson.options', 'configure'])
const SKIP = new Set(['node_modules', '.git', '.orivon', 'program', 'build', 'dist', 'orivon-libs', 'orivon-release'])

export const isSource = (path: string): boolean => {
  const parts = path.split('/')
  if (parts.slice(0, -1).some((part) => SKIP.has(part) || part.startsWith('.'))) return false
  const name = parts.at(-1) as string
  return NAMES.has(name) || EXTENSIONS.has(extname(name))
}

/** A digest of each source file below `root`, by path. */
export function sourcesOf (root: string, under = '', found = new Map<string, string>()): Map<string, string> {
  let entries
  try {
    entries = readdirSync(join(root, under), { withFileTypes: true })
  } catch {
    return found
  }
  for (const entry of entries) {
    const path = under === '' ? entry.name : `${under}/${entry.name}`
    if (entry.isDirectory()) {
      if (!SKIP.has(entry.name) && !entry.name.startsWith('.')) sourcesOf(root, path, found)
    } else if (isSource(path)) {
      try {
        found.set(path, createHash('sha256').update(readFileSync(join(root, path))).digest('hex'))
      } catch {
        // Gone between the listing and the reading.
      }
    }
  }
  return found
}

/** The paths whose digest differs between the two. */
export function differing (before: Map<string, string>, after: Map<string, string>): string[] {
  return [...new Set([...before.keys(), ...after.keys()])].filter((path) => before.get(path) !== after.get(path))
}

export interface SourceWatch { close (): void }

/**
 * Calls `build` after the sources under `dir` change. `from` is what the last build was given. A path that two builds in a
 * row changed themselves is a file a build writes, and is left out from then on.
 */
export function watchSources (dir: string, from: Map<string, string>, build: () => Promise<void>, failed: (why: string) => void, quietMs = QUIET_MS): SourceWatch {
  let given = from
  let churned = new Set<string>()
  const made = new Set<string>()
  let timer: NodeJS.Timeout | undefined
  let running = false
  let closed = false
  let again = false
  const settle = async (): Promise<void> => {
    if (running) {
      again = true
      return
    }
    running = true
    do {
      again = false
      const now = sourcesOf(dir)
      if (differing(given, now).every((path) => made.has(path))) break
      given = now
      await build().catch((error: unknown) => { failed(error instanceof Error ? error.message : String(error)) })
      const written = new Set(differing(given, sourcesOf(dir)))
      for (const path of written) if (churned.has(path)) made.add(path)
      churned = written
      if (written.size > 0) again = true
    } while (again && !closed)
    running = false
  }
  let watcher: TreeWatch | undefined
  try {
    watcher = watchTree(dir, (name) => {
      if (name !== null && !isSource(name)) return
      clearTimeout(timer)
      timer = setTimeout(() => { if (!closed) void settle() }, quietMs)
    })
  } catch (error) {
    failed((error as Error).message)
  }
  return {
    close () {
      closed = true
      clearTimeout(timer)
      watcher?.close()
    }
  }
}
