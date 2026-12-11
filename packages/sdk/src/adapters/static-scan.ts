// Which scripts of a folder of pages the SDK bundles: one that loads a Node module or `electron`, or that calls `require()` for
// a file or a package, since a browser has no `require`. A module script is followed through the files of the site it imports
// by a relative path, as a browser follows them. A script that asks first whether `require`, `module`, `exports` or `define` is
// there (the pattern of a file written to run with or without a module system) is left as it is: in a page it takes the branch
// that needs none.
import { readFileSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { scanSource } from '../detect/scan.ts'

/** No file loads a module without one of these words (an `export` may name the file it passes on), so a file without them is not parsed. */
const LOADS = /\b(?:require|import|export)\b/
const REQUIRES = /\brequire\s*\(/
const ASKS_FIRST = /\btypeof\s+(?:require|module|exports|define)\b/
/** Whether the script `text` calls `require` itself, as a page of an Electron window with Node integration may: one that asks first whether there is a `require` is not counted, since it runs without. */
export const callsRequire = (text: string): boolean => REQUIRES.test(text) && !ASKS_FIRST.test(text)
/** What an import with no extension is tried with, in order. */
const TRIED = ['', '.js', '.mjs', '.ts', '.tsx', '.jsx']
/** How many files one script is followed through: more than any site of plain pages imports. */
const MOST_FILES = 4096

interface Loads {
  needs: boolean
  /** The relative paths the file imports. */
  relative: string[]
}

const NOTHING: Loads = { needs: false, relative: [] }

/** `size:time` of the file at `path`, undefined when it is no file: what tells a file that changed from one that did not. */
export function stampOf (path: string): string | undefined {
  try {
    const stat = statSync(path)
    return stat.isFile() ? `${String(stat.size)}:${String(stat.mtimeMs)}` : undefined
  } catch {
    return undefined
  }
}

export interface ScriptScan {
  /** Whether the script `text`, written in `file` (its own file, or the page that holds it), is one the SDK bundles. */
  needs (text: string, file: string, kind: 'classic' | 'module'): boolean
}

/** A scan that remembers what each file loads for as long as the file stays as it is. `packages` are the packages the project depends on: a bare `buffer` among them is that package. */
export function scriptScan (packages: ReadonlySet<string>): ScriptScan {
  const known = new Map<string, { stamp: string, loads: Loads }>()
  const loadsOf = (text: string, file: string): Loads => {
    if (!LOADS.test(text) || ASKS_FIRST.test(text)) return NOTHING
    const scan = scanSource(text, file, { packages })
    return {
      needs: scan.uses.length > 0 || (REQUIRES.test(text) && scan.imports.length > 0),
      relative: scan.imports.map((one) => one.specifier).filter((specifier) => specifier.startsWith('./') || specifier.startsWith('../'))
    }
  }
  const ofFile = (file: string, stamp: string): Loads => {
    const had = known.get(file)
    if (had?.stamp === stamp) return had.loads
    const loads = loadsOf(readFileSync(file, 'utf8'), file)
    known.set(file, { stamp, loads })
    return loads
  }
  return {
    needs (text, file, kind) {
      const first = loadsOf(text, file)
      if (first.needs || kind === 'classic') return first.needs
      const seen = new Set([file])
      const queue = first.relative.map((specifier) => ({ specifier, from: file }))
      for (let next = queue.shift(); next !== undefined && seen.size < MOST_FILES; next = queue.shift()) {
        const base = resolve(dirname(next.from), next.specifier)
        const found = TRIED.map((extension) => base + extension).find((path) => !seen.has(path) && stampOf(path) !== undefined)
        const stamp = found === undefined ? undefined : stampOf(found)
        if (found === undefined || stamp === undefined) continue
        seen.add(found)
        const loads = ofFile(found, stamp)
        if (loads.needs) return true
        for (const specifier of loads.relative) queue.push({ specifier, from: found })
      }
      return false
    }
  }
}
