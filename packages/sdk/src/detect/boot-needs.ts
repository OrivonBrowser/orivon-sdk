// What an Electron app needs before a line of its own runs. The script that starts its main process holds the page until the
// Web3site may keep files in a private folder, so that permission is a row and a capability of every Electron app: at the line
// of its own code that asks for it where there is one, and at the `electron` block of orivon.json where none does.
import { readFileSync } from 'node:fs'
import { relative, sep } from 'node:path'
import type { Project } from '../project.ts'
import * as words from '../words.ts'
import { lineOf } from './entries.ts'
import { READS, byPlace } from './permissions.ts'
import type { Detection } from './types.ts'

/** The permission the start of an Electron app waits for, as its row and its capability name it. */
export const BOOT_PERMISSION = 'fs'

/** `found` with the permission an Electron app starts behind, where `project` is one and no line of its code asks for it. */
export function withBootNeeds (project: Project, found: Detection): Detection {
  if (project.settings.electron === undefined || found.rows.some((row) => row.permission === BOOT_PERMISSION)) return found
  const file = project.file === null ? words.PROJECT_FILE : relative(project.dir, project.file).split(sep).join('/')
  const line = project.file === null ? 1 : lineOf(readFileSync(project.file, 'utf8'), '"electron"')
  const row = { permission: BOOT_PERMISSION, value: null, reads: READS[BOOT_PERMISSION] ?? BOOT_PERMISSION, file, line }
  return { ...found, rows: [...found.rows, row].sort(byPlace), capabilities: { ...found.capabilities, [BOOT_PERMISSION]: found.capabilities[BOOT_PERMISSION] ?? {} } }
}
