// The shim's compiled modules as a bundler is pointed at them: the names its table has a module for (`fs`, `node:fs`,
// `electron`), the file of each for a page and for a server, and the built-ins it has none for. Everything is read from the
// shim's own package: the table it exports as `./aliases`, and the files its `exports` name.
import { existsSync, readFileSync } from 'node:fs'
import { isBuiltin } from 'node:module'
import { join, normalize, sep } from 'node:path'
import { isFields } from '../findings.ts'
import * as words from '../words.ts'
import { exportTarget } from './package-exports.ts'

/** Who asks for a module: a page, which gets the shim's, or code that runs in Node, which has its own. */
export type Side = 'page' | 'server'

export interface ShimModules {
  /** The shim's folder. */
  root: string
  /** Every name the shim has a module for, as code imports it. */
  specifiers: readonly string[]
  /** The file `specifier` stands for: the compiled module for a page; for a server only a file the shim ships for Node in place of the page's (the stand-in of `electron`), since Node has the rest itself. */
  fileOf (specifier: string, side: Side): string | undefined
  /** Whether `specifier` is a Node built-in the shim has no module for: one its table lists so, any other `node:` name, or one the running Node has. */
  isUnmapped (specifier: string): boolean
  /** The notices (`/*! ... *\/`) the shim's files among `files` carry, each once: what a minifier drops and a bundle that holds those files must keep. */
  noticesOf (files: readonly string[]): string[]
  /** The shim's module whose import waits for the SQLite engine to start, where the shim ships one. */
  readyFile (): string | undefined
}

const TABLE = './aliases'
const CONDITIONS: Readonly<Record<Side, readonly string[]>> = { page: ['browser', 'import'], server: ['node', 'import'] }
const NOTICE = /\/\*![\s\S]*?\*\//g

function jsonOf (file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}

/** The modules of the shim at `root`. Throws the sentence that says so when that shim ships no compiled modules. */
export function shimModules (root: string): ShimModules {
  const own = jsonOf(join(root, 'package.json'))
  const exportsMap = isFields(own) ? own['exports'] : undefined
  const name = isFields(own) && typeof own['name'] === 'string' ? own['name'] : ''
  const tableFile = exportTarget(exportsMap, TABLE, [])
  const table = tableFile === undefined ? undefined : jsonOf(join(root, tableFile))
  if (!isFields(table) || !isFields(table['modules'])) throw new Error(words.adaptersShimNotBuilt(root))
  const targets = new Map<string, string>()
  for (const [specifier, target] of Object.entries(table['modules'])) {
    if (typeof target === 'string' && target.startsWith(`${name}/`)) targets.set(specifier, `.${target.slice(name.length)}`)
  }
  const listed = new Set(Array.isArray(table['unmapped']) ? table['unmapped'].filter((entry): entry is string => typeof entry === 'string') : [])
  const within = `${root}${sep}`
  const notices = new Map<string, string[]>()
  const fileFor = (specifier: string, side: Side): string | undefined => {
    const subpath = targets.get(specifier)
    const target = subpath === undefined ? undefined : exportTarget(exportsMap, subpath, CONDITIONS[side])
    return target === undefined ? undefined : join(root, target)
  }
  return {
    root,
    readyFile () {
      const target = exportTarget(exportsMap, './node/sqlite/ready', CONDITIONS.page)
      return target === undefined ? undefined : join(root, target)
    },
    specifiers: [...targets.keys()],
    fileOf (specifier, side) {
      const file = fileFor(specifier, side)
      if (file === undefined || side === 'page') return file
      return file === fileFor(specifier, 'page') ? undefined : file
    },
    isUnmapped: (specifier) => !targets.has(specifier) && (specifier.startsWith('node:') || listed.has(specifier) || isBuiltin(specifier)),
    noticesOf (files) {
      const found = new Set<string>()
      for (const id of files) {
        // In the system's own separators: Vite names a file with `/` on Windows too.
        const file = normalize(id.split('?')[0] as string)
        if (!file.startsWith(within)) continue
        let held = notices.get(file)
        if (held === undefined) {
          held = existsSync(file) ? readFileSync(file, 'utf8').match(NOTICE) ?? [] : []
          notices.set(file, held)
        }
        for (const notice of held) found.add(notice)
      }
      return [...found]
    }
  }
}
