// The names of what a project's folder holds, as far as telling its framework needs them.
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { RELEASE_FOLDER } from './project-settings.ts'

const SKIPPED_FOLDERS = ['node_modules', RELEASE_FOLDER]

/** The names in `root`, and the names inside each folder of it, as forward-slash paths: enough to tell a framework by its config files and a site by its index page. */
export function listProject (root: string): string[] {
  const found: string[] = []
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      found.push(entry.name)
    } else if (!entry.name.startsWith('.') && !SKIPPED_FOLDERS.includes(entry.name)) {
      for (const inner of readdirSync(join(root, entry.name), { withFileTypes: true })) if (!inner.isDirectory()) found.push(`${entry.name}/${inner.name}`)
    }
  }
  return found.sort()
}
