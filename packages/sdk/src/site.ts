// The folder a manifest describes, as the rules see it: files read by a path the manifest wrote, never by one the
// rules built, and never from outside the folder.
import { lstatSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { decodePercentEscapes } from './synced/canonical-path.ts'

export const MANIFEST_PATH = '.well-known/orivon.json'
/** The folder of the site that holds the plugins' files, one folder for each plugin. */
export const PLUGINS_FOLDER = 'orivon-plugins'
export const DDOC_PATH = '.well-known/orivon-ddoc.json'
/** What an id and a version may be made of for `pack`, which names the CAR file after them. */
export const CAR_NAME = /^[A-Za-z0-9._+-]+$/

export interface Site {
  /** Every regular file under the folder, as forward-slash paths relative to it, sorted. */
  files(): string[]
  /** The bytes of the file a relative path stands for (`fileName`), or undefined when the path is not a regular file inside the folder. */
  read(path: string): Buffer | undefined
}

/**
 * The name a path the manifest writes stands for in the folder. The browser requests a file at its percent-escaped path
 * and a file's own name is that path decoded, so `a%20b.css` and `a b.css` are one file; the manifest `hash` writes
 * spells it the first way. Undefined when an escape is malformed.
 */
export function fileName (path: string): string | undefined {
  return decodePercentEscapes(path) ?? undefined
}

export type PathProblem = 'not-relative' | 'url' | 'unsafe'

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i

function decoded (segment: string): string | undefined {
  try {
    return decodeURIComponent(segment)
  } catch {
    return undefined
  }
}

/** Why a path a manifest names cannot be a path in the site folder, or undefined when it can. */
export function pathProblem (path: string): PathProblem | undefined {
  if (path.startsWith('/')) return 'not-relative'
  if (URL_SCHEME.test(path)) return 'url'
  if (path === '' || path.includes('\\') || /[\u0000-\u001f]/.test(path)) return 'unsafe'
  const unsafe = path.split('/').some((segment) => {
    const plain = decoded(segment)
    return segment === '' || plain === undefined || plain === '.' || plain === '..' || plain.includes('/') || plain.includes('\\')
  })
  return unsafe ? 'unsafe' : undefined
}

function walkFiles (root: string, relative: string, found: string[]): void {
  for (const entry of readdirSync(join(root, relative), { withFileTypes: true })) {
    const path = relative === '' ? entry.name : `${relative}/${entry.name}`
    if (entry.isDirectory()) walkFiles(root, path, found)
    else if (entry.isFile()) found.push(path)
  }
}

/** The folder at `root` on this computer; a symlink that leaves it reads as absent. */
export function diskSite (root: string): Site {
  return {
    files () {
      const found: string[] = []
      try {
        walkFiles(root, '', found)
      } catch {
        return []
      }
      return found.sort()
    },
    read (path) {
      const name = pathProblem(path) === undefined ? fileName(path) : undefined
      if (name === undefined) return undefined
      try {
        const real = realpathSync(join(root, name))
        const inside = realpathSync(root)
        if (!real.startsWith(`${inside}${sep}`) || !statSync(real).isFile() || lstatSync(join(root, name)).isDirectory()) return undefined
        return readFileSync(real)
      } catch {
        return undefined
      }
    }
  }
}
