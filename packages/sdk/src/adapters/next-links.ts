// The files a Next project's bundlers load in place of a Node built-in or `electron`: one small CommonJS module for each module
// of the shim, written into the project's own `.orivon/next`. Each loads the shim's notice and then the shim's module as
// `require()` gives it, so an `import` and a `require()` of one name share one module object, webpack and Turbopack are pointed
// at one file for a name, and the notice is in whatever bundle holds the shim's code: a minifier drops a comment and keeps a
// module. A shim that is outside the project is copied into the same folder first, because Turbopack reads no file outside the
// project. Nothing is written while the files are the ones this shim gives.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, sep } from 'node:path'
import { isFields } from '../findings.ts'
import { STATE_FOLDER } from '../project-settings.ts'
import { exportTarget } from './package-exports.ts'
import { shimModules } from './shim-modules.ts'
import type { ShimModules } from './shim-modules.ts'

/** Where the files are written, from the project's folder. */
export const LINKS_FOLDER = `${STATE_FOLDER}/next`
const COPY = 'shim'
const STAMP = 'links.json'
const NOTICE = 'notice.cjs'
const TABLE = './aliases'
const COMPILED = 'dist'
/** The declarations among the shim's compiled files, which no bundle reads. */
const NOT_COPIED = 'types'
/** A page's bundle asking as `require()` does: the module object Node would give, for an `import` too. */
const AS_REQUIRE = ['browser', 'require']
const HEAD = '// Written by orivon-sdk for Next.js, and written again when the shim changes: not a file to edit.\n\'use strict\'\n'

export interface Links {
  /** The folder the files are in. */
  dir: string
  /** Every name the shim has a module for, as code imports it. */
  specifiers: readonly string[]
  /** The file a page's bundle loads for `specifier`. */
  pageFile (specifier: string): string | undefined
  /** The file a server's bundle loads for `specifier`: only one the shim ships for Node in place of the page's, since Node has the rest itself. */
  serverFile (specifier: string): string | undefined
  /** Whether `specifier` is a Node built-in the shim has no module for. */
  isUnmapped (specifier: string): boolean
}

function jsonOf (file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}

const within = (folder: string, file: string): boolean => {
  const path = relative(folder, file)
  return path !== '' && !path.startsWith('..') && !isAbsolute(path)
}

/** `to` as a module beside `from` asks for it: with forward slashes, and a leading `./` where it does not climb. */
const asked = (from: string, to: string): string => {
  const path = relative(dirname(from), to).split(sep).join('/')
  return path.startsWith('.') ? path : `./${path}`
}

/** Every file under `folder`, in the order of their names. */
function filesUnder (folder: string): string[] {
  const entries = readdirSync(folder, { withFileTypes: true }).sort((one, other) => (one.name < other.name ? -1 : 1))
  return entries.flatMap((entry) => (entry.isDirectory() ? filesUnder(join(folder, entry.name)) : [join(folder, entry.name)]))
}

/** `text` as the file `file`, put in place whole. */
function place (file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true })
  const partial = `${file}.${String(process.pid)}.part`
  writeFileSync(partial, text)
  renameSync(partial, file)
}

/** What the files were written from: the shim's folder, its version and its table as it stands. */
function stampOf (shim: string, own: unknown, table: string): string {
  const at = statSync(table)
  return JSON.stringify({ shim, version: isFields(own) ? own['version'] : undefined, table: [at.mtimeMs, at.size] })
}

/** Each name of the shim's table with the path of its own package it stands for (`fs` and `node:fs` give `./node/fs`). */
function targetsOf (own: unknown, table: unknown): Map<string, string> {
  const name = isFields(own) && typeof own['name'] === 'string' ? own['name'] : ''
  const targets = new Map<string, string>()
  if (!isFields(table) || !isFields(table['modules'])) return targets
  for (const [specifier, target] of Object.entries(table['modules'])) {
    if (typeof target === 'string' && target.startsWith(`${name}/`)) targets.set(specifier, `.${target.slice(name.length)}`)
  }
  return targets
}

/**
 * The files of `project` for the shim at `shim`, written when they are not the ones that shim gives. Throws the sentence that
 * says so when the shim ships no compiled modules.
 */
export function linksOf (project: string, shim: string): Links {
  shimModules(shim)
  const dir = join(project, LINKS_FOLDER)
  const own = jsonOf(join(shim, 'package.json'))
  const exportsMap = isFields(own) ? own['exports'] : undefined
  const tableFile = join(shim, exportTarget(exportsMap, TABLE, []) ?? '')
  const targets = targetsOf(own, jsonOf(tableFile))
  const root = within(project, shim) ? shim : join(dir, COPY)
  const fileOf = (specifier: string): string | undefined => {
    const target = targets.get(specifier)
    return target === undefined ? undefined : join(dir, `${target.slice(2)}.cjs`)
  }
  const stamp = stampOf(shim, own, tableFile)
  let modules: ShimModules | undefined
  if (!existsSync(join(dir, STAMP)) || readFileSync(join(dir, STAMP), 'utf8') !== stamp) {
    rmSync(dir, { recursive: true, force: true })
    if (root !== shim) {
      const types = join(shim, COMPILED, NOT_COPIED)
      cpSync(join(shim, COMPILED), join(root, COMPILED), { recursive: true, filter: (source) => source !== types })
      for (const file of ['package.json', 'LICENSE']) if (existsSync(join(shim, file))) cpSync(join(shim, file), join(root, file))
    }
    modules = shimModules(root)
    const notice = join(dir, NOTICE)
    place(notice, `${HEAD}module.exports = ${JSON.stringify(modules.noticesOf(filesUnder(join(root, COMPILED))))}\n`)
    for (const target of new Set(targets.values())) {
      const file = join(dir, `${target.slice(2)}.cjs`)
      const module = exportTarget(exportsMap, target, AS_REQUIRE)
      if (module !== undefined) place(file, `${HEAD}require('${asked(file, notice)}')\nmodule.exports = require('${asked(file, join(root, module))}')\n`)
    }
    place(join(dir, STAMP), stamp)
  }
  const read = modules ?? shimModules(root)
  return {
    dir,
    specifiers: read.specifiers,
    pageFile: fileOf,
    serverFile: (specifier) => read.fileOf(specifier, 'server'),
    isUnmapped: (specifier) => read.isUnmapped(specifier)
  }
}
