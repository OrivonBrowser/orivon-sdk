// SQLite's engine starts asynchronously and a database opens at once, so the shim's `ready` module, which waits for the engine,
// is imported ahead of the code that opens one. A build puts it ahead of the project's own modules: put inside the shim's module,
// a package's `require` of SQLite would reach the wait, which no bundler allows. A dev server serves each module as it is, where
// only a wait inside the shim's module holds back what imports it. A build adds the wait to the files that open a database, or
// import a package that does, and to no other: a top-level await changes what a file can be built into.
import { normalize } from 'node:path'
import { dependenciesWhere, ownCode, real } from './project-walk.ts'
import type { ShimModules } from './shim-modules.ts'

/** The names that open a database. */
const OPENERS = ['node:sqlite', 'better-sqlite3']

/** The text of the shim's file `file` of `modules` with the wait for the engine ahead of it, and nothing for any other file or a shim with no `ready` module. */
export function sqliteStart (modules: ShimModules): (file: string, code: string) => string | undefined {
  const ready = modules.readyFile()
  const openers = new Set(OPENERS.flatMap((name) => { const file = modules.fileOf(name, 'page'); return file === undefined ? [] : [real(file)] }))
  return (file, code) => (ready !== undefined && openers.has(real(file)) ? waitingFor(ready, code) : undefined)
}

/**
 * `code` with the import of the shim's `ready` module ahead of it, on its first line so a source map keeps its lines. A `#!`
 * line, which only the first line of a file may be, is emptied.
 */
export const waitingFor = (ready: string, code: string): string => `import ${JSON.stringify(ready)};${code.startsWith('#!') ? code.replace(/^#!.*/, '') : code}`

/**
 * The module a desktop app's page waits through in place of `ready`: on the desktop the app opens its databases with its own
 * `better-sqlite3`, and the shim's engine must not start there.
 */
export const ONLY_IN_ORIVON = 'virtual:orivon-sqlite-ready'
export const onlyInOrivon = (ready: string): string => `if (globalThis.orivon !== undefined) await import(${JSON.stringify(ready)})\n`

const CODE = /\.(?:[cm]?[jt]sx?)$/
const NAMES_ONE = /['"](?:node:sqlite|better-sqlite3)['"]/

/** What a Vite build of a project needs to know about its databases. */
export interface SqliteUse {
  /** Whether anything of the project, or of a package it depends on, opens one. */
  used: boolean
  /** Whether a file of the project with this text waits: it names SQLite, or imports a package that does. */
  opens (code: string): boolean
  /** Whether every Worker the project's own code starts is a module, and it starts one: then a Worker can hold the wait. */
  moduleWorkers: boolean
}

export const NO_SQLITE: SqliteUse = { used: false, opens: () => false, moduleWorkers: false }

const holdsName = (code: string): boolean => NAMES_ONE.test(code)
const WORKER = /new\s+(?:Shared)?Worker\s*\(/g

export function sqliteUse (root: string): SqliteUse {
  const packages = dependenciesWhere(root, holdsName, 'better-sqlite3').map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const imported = packages.length === 0 ? undefined : new RegExp(`(?:from|import|require\\s*\\()\\s*\\(?\\s*['"](?:${packages.join('|')})(?:/[^'"]*)?['"]`)
  const opens = (code: string): boolean => holdsName(code) || imported?.test(code) === true
  let used = imported !== undefined
  let workers = 0
  let modules = 0
  for (const code of ownCode(root)) {
    used ||= holdsName(code)
    for (const found of code.matchAll(WORKER)) {
      workers += 1
      if (/type\s*:\s*['"]module['"]/.test(code.slice(found.index, found.index + 200))) modules += 1
    }
  }
  return { used, opens, moduleWorkers: workers > 0 && workers === modules }
}

/** Whether a module Vite reads is code of the project in `root`, or an inline script of one of its pages: what gets the wait in a build. */
export function isOwnCode (id: string, root: string): boolean {
  if (id.startsWith('\0') || /[\\/]node_modules[\\/]/.test(id) || !normalize(id).startsWith(normalize(`${root}/`))) return false
  return id.includes('html-proxy') ? id.endsWith('.js') : CODE.test(id.split('?')[0] as string)
}
