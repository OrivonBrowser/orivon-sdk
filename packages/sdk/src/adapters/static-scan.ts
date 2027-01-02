// Which scripts of a folder of pages the SDK bundles: one that loads a Node module or `electron`, or that calls `require()` for
// a file or a package, since a browser has no `require`. One that uses only the page's own functions (`fetch`, `navigator`,
// `orivon`) needs none of that, and is left as it is. A module script is followed through the files of the site it imports
// by a relative path, as a browser follows them. A script that asks first whether `require`, `module`, `exports` or `define` is
// there (the pattern of a file written to run with or without a module system) is left as it is: in a page it takes the branch
// that needs none. One that loads a package a plugin replaces, itself or through those files, is bundled too.
import { asksServerHalf } from '../detect/ws-server.ts'
import { readFileSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { loadsIn } from '../detect/loads.ts'
import { PAGE_MODULES, scanSource } from '../detect/scan.ts'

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
  /** The relative paths the file imports, and the names of the others. */
  relative: string[]
  bare: string[]
}

const NOTHING: Loads = { needs: false, relative: [], bare: [] }

/** `size:time` of the file at `path`, undefined when it is no file: what tells a file that changed from one that did not. */
export function stampOf (path: string): string | undefined {
  try {
    const stat = statSync(path)
    return stat.isFile() ? `${String(stat.size)}:${String(stat.mtimeMs)}` : undefined
  } catch {
    return undefined
  }
}

/** The file a relative `specifier` of the file `from` loads: the path as written, else with each extension of `TRIED`; undefined when none is a file. */
function fileOf (from: string, specifier: string): string | undefined {
  const base = resolve(dirname(from), specifier.replace(/[?#].*$/, ''))
  return TRIED.map((extension) => base + extension).find((path) => stampOf(path) !== undefined)
}

const isRelative = (specifier: string): boolean => specifier.startsWith('./') || specifier.startsWith('../')

/** The files the script at `file` loads by a relative address, by `import`, `export ... from`, `import()` or `require()`; none for a file that cannot be read. */
export function importedFiles (file: string): string[] {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return []
  }
  if (!LOADS.test(text)) return []
  return scanSource(text, file).imports.flatMap((one) => (isRelative(one.specifier) ? [fileOf(file, one.specifier)].filter((found) => found !== undefined) : []))
}

export interface ScriptScan {
  /** Whether the script `text`, written in `file` (its own file, or the page that holds it), is one the SDK bundles. */
  needs (text: string, file: string, kind: 'classic' | 'module', replaced?: ReadonlySet<string>): boolean
}

/** A scan that remembers what each file loads for as long as the file stays as it is. `packages` are the packages the project depends on: a bare `buffer` among them is that package. */
export function scriptScan (packages: ReadonlySet<string>): ScriptScan {
  const known = new Map<string, { stamp: string, loads: Loads }>()
  const loadsOf = (text: string, file: string): Loads => {
    if (!LOADS.test(text)) return NOTHING
    // A file that asks first loads nothing a page lacks, but a plugin's replacement holds in it too.
    if (ASKS_FIRST.test(text)) return { ...NOTHING, bare: loadsIn(text).map((one) => one.specifier).filter((name) => !isRelative(name)) }
    const scan = scanSource(text, file, { packages })
    const named = scan.imports.map((one) => one.specifier)
    return {
      // SQLite, and the server of `ws`, are answered by a build alone.
      needs: scan.uses.some((use) => !PAGE_MODULES.has(use.module)) || (REQUIRES.test(text) && scan.imports.length > 0) || named.includes('better-sqlite3') || (named.includes('ws') && asksServerHalf(text)),
      relative: scan.imports.map((one) => one.specifier).filter(isRelative),
      bare: scan.imports.map((one) => one.specifier).filter((name) => !isRelative(name))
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
    needs (text, file, kind, replaced = new Set()) {
      const wants = (loads: Loads): boolean => loads.needs || loads.bare.some((name) => replaced.has(name))
      const first = loadsOf(text, file)
      if (wants(first) || kind === 'classic') return wants(first)
      const seen = new Set([file])
      const queue = first.relative.map((specifier) => ({ specifier, from: file }))
      for (let next = queue.shift(); next !== undefined && seen.size < MOST_FILES; next = queue.shift()) {
        const found = fileOf(next.from, next.specifier)
        const stamp = found === undefined || seen.has(found) ? undefined : stampOf(found)
        if (found === undefined || stamp === undefined) continue
        seen.add(found)
        const loads = ofFile(found, stamp)
        if (wants(loads)) return true
        for (const specifier of loads.relative) queue.push({ specifier, from: found })
      }
      return false
    }
  }
}
