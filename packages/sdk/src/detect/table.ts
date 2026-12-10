// The blocks `start` and `build` print, by one rule: two spaces, then each cell padded to the longest of its column plus
// three, the last cell of a row as it is. The Permissions block is its title, then a row for each permission, by file and
// then line.
import * as words from '../words.ts'
import { byPlace } from './permissions.ts'
import type { PermissionRow } from './types.ts'

const GAP = 3

/** The lines of a block's rows, each cell padded to its column. */
export function columns (rows: readonly (readonly string[])[]): string[] {
  const widths: number[] = []
  for (const row of rows) row.forEach((cell, at) => { widths[at] = Math.max(widths[at] ?? 0, cell.length) })
  return rows.map((row) => `  ${row.map((cell, at) => (at === row.length - 1 ? cell : cell.padEnd((widths[at] ?? 0) + GAP))).join('')}`)
}

/** The Permissions block, or no line at all when there is no row. */
export function permissionsBlock (rows: readonly PermissionRow[]): string[] {
  if (rows.length === 0) return []
  const cells = [...rows].sort(byPlace).map((row) => [
    row.value === null ? row.permission : `${row.permission} ${row.value}`,
    row.reads,
    `${row.file}:${String(row.line)}`
  ])
  return [words.PERMISSIONS_TITLE, ...columns(cells)]
}
