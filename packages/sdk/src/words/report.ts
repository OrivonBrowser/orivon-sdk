// The Node and Electron support report: what a site uses that Orivon does not run as Node or Electron does, one line each, and the count under them.
import { shown } from './shared.ts'

/** The title of the block. */
export const SUPPORT_TITLE = 'Node and Electron support'

/** The first cell of a line: the mark of its level and the level's name, as the Web3sites page prints them. */
export const SUPPORT_LEVEL_CELLS = {
  unsupported: '✕ unsupported',
  partial: '◐ partial',
  different: '≠ different',
  security: '! security',
  unknown: '? unknown'
} as const

/** The line under the block. */
export const supportSummary = (unsupported: number, review: number): string => `${String(unsupported)} unsupported, ${String(review)} to review`

/** What stands for the call's first argument in a note that names it, when the code does not write it as a value. */
export const FIRST_ARGUMENT_UNWRITTEN = 'it'

/** The note of an import of a built-in that a tab does not have, and of a use of an export of `electron` it does not have. */
export const SUPPORT_NO_MODULE = 'a tab has no such module: the import fails'
export const SUPPORT_NO_EXPORT = 'a tab has no such export of electron'

/** The note of a member the table has no row for, with the version of Node or Electron the table follows. */
export const supportNoRow = (runtime: string, version: string): string => `the support table for ${runtime} ${version} has no row for it`

/** The finding of a report that could not be made, and why. */
export const supportSkipped = (reason: string): string => `the Node and Electron support report was skipped: ${reason}`
export const supportTableAbsent = (root: string): string => `the shim at ${shown(root)} has no support.json`
export const supportTableSchema = (schema: unknown): string => `support.json is schema ${shown(schema)}, and this SDK reads schema 1`
export const supportTableUnreadable = (reason: string): string => `support.json cannot be read: ${reason}`
export const supportTableNotTable = (where: string, wanted: string): string => `support.json is not a support table: ${where} is not ${wanted}`
