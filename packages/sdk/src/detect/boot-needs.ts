// What an Electron app needs before a line of its own runs. Where the build packs files for the app (`electron.files`), the script
// that starts its main process writes them into the Web3site's private folder first and holds the page until the Web3site may keep
// files there, so that permission is a row and a capability of such an app: at the line of its own code that asks for it where there
// is one, and at the `electron` block of orivon.json where none does. An app that lists no files starts at once, and `fs` is a row
// of its own, as any permission is, where its code uses files.
import { readFileSync } from 'node:fs'
import { relative, sep } from 'node:path'
import type { Project } from '../project.ts'
import * as words from '../words.ts'
import { lineOf } from './entries.ts'
import { READS, byPlace } from './permissions.ts'
import type { Detection } from './types.ts'

/** The permission the start of an Electron app that packs files waits for, as its row and its capability name it. */
export const BOOT_PERMISSION = 'fs'

/** Whether the start of `project` waits for the private folder: it is an Electron app and lists files, which the start writes there before main runs. */
export const startsBehindFiles = (project: Project): boolean => (project.settings.electron?.files?.length ?? 0) > 0

/** `found` with the permission an Electron app starts behind, where `project` is one that packs files and no line of its code asks for it. */
export function withBootNeeds (project: Project, found: Detection): Detection {
  if (!startsBehindFiles(project) || found.rows.some((row) => row.permission === BOOT_PERMISSION)) return found
  const file = project.file === null ? words.PROJECT_FILE : relative(project.dir, project.file).split(sep).join('/')
  const line = project.file === null ? 1 : lineOf(readFileSync(project.file, 'utf8'), '"electron"')
  const row = { permission: BOOT_PERMISSION, value: null, reads: READS[BOOT_PERMISSION] ?? BOOT_PERMISSION, file, line }
  return { ...found, rows: [...found.rows, row].sort(byPlace), capabilities: { ...found.capabilities, [BOOT_PERMISSION]: found.capabilities[BOOT_PERMISSION] ?? {} } }
}
