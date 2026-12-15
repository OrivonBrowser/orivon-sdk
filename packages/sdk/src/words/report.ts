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

/**
 * What stands for the call's first argument in a note that names it, when the code does not write it as a value. It is a placeholder,
 * so it reads in a note whose argument is a path, a host, an algorithm or a scheme: `missing folders above <argument> are created`,
 * `does nothing: <argument>:// is not served`.
 */
export const FIRST_ARGUMENT_UNWRITTEN = '<argument>'

/** The line of a package whose other lines the report leaves out: how many of its functions work differently, and how many the table has no row for. */
export function supportPackageLine (name: string, differ: number, unknown: number): string {
  const functions = (count: number): string => `${String(count)} ${count === 1 ? 'function' : 'functions'}`
  const clauses = [
    differ === 0 ? '' : `${functions(differ)} ${differ === 1 ? 'works' : 'work'} slightly differently`,
    unknown === 0 ? '' : `${differ === 0 ? functions(unknown) : String(unknown)} ${unknown === 1 ? 'has' : 'have'} no row in the support table`
  ]
  return `${name}: ${clauses.filter((clause) => clause !== '').join(' and ')}`
}

/** The line under the summary of a report that left out lines: how to print them. */
export const SUPPORT_FULL_HINT = 'Add --full to list the functions of those packages.'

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
