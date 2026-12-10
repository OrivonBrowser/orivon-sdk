// The shim's support table as the report reads it: `support.json` of the shim at `shimRoot()`, held to its schema, with each
// row's level given (an Electron row may leave it out where its behaviour gives it). A table that is not there, or is not one
// this SDK reads, is one finding and no table, so `start` and `build` go on without the report.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { isFields, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { shimRoot } from '../shim-location.ts'
import * as words from '../words.ts'
import type { SupportLevel, SupportModule, SupportRow, SupportTable } from './support-table.ts'

/** The table as the shim exports it, and the file a finding about it names. */
export const SUPPORT_TABLE_FILE = '@orivon/shim/support.json'

const LEVELS: readonly string[] = ['full', 'partial', 'different', 'security', 'unsupported'] satisfies readonly SupportLevel[]
/** The level an Electron row's behaviour gives it when the row writes none. */
const LEVEL_OF_BEHAVIOUR: Readonly<Record<string, SupportLevel>> = { works: 'full', partial: 'partial', different: 'different', inert: 'different', rejects: 'unsupported', throws: 'unsupported' }
/** What the shim's resolver answers for a package that exports no such file. */
const NOT_EXPORTED = new Set(['MODULE_NOT_FOUND', 'ERR_PACKAGE_PATH_NOT_EXPORTED'])

export type TableRead = { table: SupportTable } | { finding: Finding }

const skipped = (reason: string): { finding: Finding } => ({ finding: warning(SUPPORT_TABLE_FILE, words.supportSkipped(reason)) })

/** The support table of the shim at `shimRoot(env)`, or the one finding that says why the report is skipped. Never throws. */
export function readSupportTable (env: NodeJS.ProcessEnv = process.env): TableRead {
  let root: string
  try {
    root = shimRoot(env)
  } catch (error) {
    return skipped((error as Error).message)
  }
  let file: string
  try {
    file = createRequire(join(root, 'package.json')).resolve(SUPPORT_TABLE_FILE)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? ''
    return skipped(NOT_EXPORTED.has(code) ? words.supportTableAbsent(root) : words.supportTableUnreadable((error as Error).message))
  }
  let value: unknown
  try {
    value = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    return skipped(words.supportTableUnreadable((error as Error).message))
  }
  const table = supportTableOf(value)
  return typeof table === 'string' ? skipped(table) : { table }
}

const isNames = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string')

/** What is wrong with a row, or the row with its level given. */
function rowOf (value: unknown, at: string): SupportRow | string {
  if (!isFields(value)) return words.supportTableNotTable(at, 'an object')
  const behaviour = value['behaviour']
  const given = typeof behaviour === 'string' && Object.hasOwn(LEVEL_OF_BEHAVIOUR, behaviour) ? LEVEL_OF_BEHAVIOUR[behaviour] : undefined
  if (behaviour !== undefined && given === undefined) return words.supportTableNotTable(`${at}.behaviour`, 'a behaviour')
  const level = value['level'] ?? given
  if (typeof level !== 'string' || !LEVELS.includes(level)) return words.supportTableNotTable(`${at}.level`, 'a level')
  if (!isNames(value['members'])) return words.supportTableNotTable(`${at}.members`, 'a list of names')
  for (const key of ['note', 'report']) if (typeof value[key] !== 'string') return words.supportTableNotTable(`${at}.${key}`, 'a string')
  if (value['absent'] !== undefined && typeof value['absent'] !== 'boolean') return words.supportTableNotTable(`${at}.absent`, 'true or false')
  return { ...value, level: level as SupportLevel } as unknown as SupportRow
}

/** What is wrong with a module, or the module with each row's level given. */
function moduleOf (value: unknown, at: string): SupportModule | string {
  if (!isFields(value)) return words.supportTableNotTable(at, 'an object')
  if (value['runtime'] !== 'node' && value['runtime'] !== 'electron') return words.supportTableNotTable(`${at}.runtime`, 'node or electron')
  for (const key of ['name', 'about']) if (typeof value[key] !== 'string') return words.supportTableNotTable(`${at}.${key}`, 'a string')
  const rows = value['rows']
  if (!Array.isArray(rows)) return words.supportTableNotTable(`${at}.rows`, 'a list')
  const read: SupportRow[] = []
  for (const [index, row] of rows.entries()) {
    const one = rowOf(row, `${at}.rows[${String(index)}]`)
    if (typeof one === 'string') return one
    read.push(one)
  }
  return { runtime: value['runtime'], name: value['name'] as string, about: value['about'] as string, rows: read }
}

/** `value` as a support table of schema 1, or what is wrong with it. */
export function supportTableOf (value: unknown): SupportTable | string {
  if (!isFields(value)) return words.supportTableNotTable('the file', 'an object')
  if (value['schema'] !== 1) return words.supportTableSchema(value['schema'])
  for (const key of ['node', 'electron']) if (typeof value[key] !== 'string') return words.supportTableNotTable(key, 'a string')
  const modules = value['modules']
  if (!Array.isArray(modules)) return words.supportTableNotTable('modules', 'a list')
  const read: SupportModule[] = []
  for (const [index, module] of modules.entries()) {
    const one = moduleOf(module, `modules[${String(index)}]`)
    if (typeof one === 'string') return one
    read.push(one)
  }
  const missing = value['missing']
  if (!isFields(missing)) return words.supportTableNotTable('missing', 'an object')
  const node = missing['node']
  const electron = missing['electron']
  if (!isNames(node)) return words.supportTableNotTable('missing.node', 'a list of names')
  if (!isNames(electron)) return words.supportTableNotTable('missing.electron', 'a list of names')
  return { schema: 1, node: value['node'] as string, electron: value['electron'] as string, modules: read, missing: { node, electron } }
}
