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

/** The line over each part of the block, indented as its rows are, so that the block reads as one. */
export const SUPPORT_HEADINGS = {
  stops: '  Stops the app where it is called:',
  limited: '  Limitations:',
  packages: '  Limitations in packages:',
  unknown: '  Not in the support table:',
  different: '  Works another way, and loses nothing:'
} as const

/** Whether a limitation can be lifted, by the row's `fix`. */
export const SUPPORT_FIXES = {
  can: 'can be built',
  core: 'needs a change in Orivon',
  browser: 'no browser can do it',
  rule: 'Orivon refuses it on purpose',
  unknown: 'not known whether it can be lifted'
} as const

const counted = (count: number, one: string, many: string): string => `${String(count)} ${count === 1 ? one : many}`

/** The line under the block: how many functions of each kind it found. */
export function supportSummary (count: { stops: number, limited: number, unknown: number, different: number }): string {
  return [
    `${counted(count.stops, 'function stops', 'functions stop')} the app`,
    `${String(count.limited)} limited`,
    ...(count.unknown === 0 ? [] : [`${String(count.unknown)} not in the table`]),
    ...(count.different === 0 ? [] : [`${counted(count.different, 'works', 'work')} another way and ${count.different === 1 ? 'loses' : 'lose'} nothing`])
  ].join(', ')
}

/**
 * What stands for the call's first argument in a note that names it, when the code does not write it as a value. It is a placeholder,
 * so it reads in a note whose argument is a path, a host, an algorithm or a scheme: `missing folders above <argument> are created`,
 * `does nothing: <argument>:// is not served`.
 */
export const FIRST_ARGUMENT_UNWRITTEN = '<argument>'

/** The line of a package: how many of its functions are limited, and how many the table has no row for. */
export function supportPackageLine (name: string, limited: number, unknown: number): string {
  const clauses = [
    limited === 0 ? '' : `${counted(limited, 'function', 'functions')} limited`,
    unknown === 0 ? '' : `${limited === 0 ? counted(unknown, 'function', 'functions') : String(unknown)} with no row in the support table`
  ]
  return `${name}: ${clauses.filter((clause) => clause !== '').join(' and ')}`
}

/** What is counted past the lines listed. */
export const supportMorePackages = (count: number): string => `and ${counted(count, 'more package', 'more packages')}`
export const supportMoreLimitations = (count: number): string => `and ${counted(count, 'more limitation', 'more limitations')}`
export const supportMoreUnknown = (count: number): string => `and ${counted(count, 'more call', 'more calls')} with no row`

/** The line under the summary of a report that left something out: how to print it. */
export const SUPPORT_FULL_HINT = 'Add --full to list every call.'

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
