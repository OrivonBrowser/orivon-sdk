// What tells one copy of a plugin's package from another: every file of it, so an edit of a plugin that is linked into a
// project is seen as much as an upgrade of one that is installed.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { join } from 'node:path'

/** Folders of a package that change no site it makes. */
const NOT_RUN = new Set(['node_modules', 'test', 'tests'])

/**
 * What a checkout of the display makes or fetches for itself, told apart from the package's own files: it differs with the
 * machine and the time (the bundle's stamp holds source times), while the sources it comes from are counted.
 */
const MADE_HERE = new Set(['dist', 'dist-coverage', 'build/protocols', 'build/run'])

/** The digest of the files of the package at `dir`, without its `node_modules`, its tests and hidden entries. */
export function packageHash (dir: string): string {
  const hash = createHash('sha256')
  const root = realpathSync(dir)
  const made = existsSync(join(root, 'build/bundle.js')) ? MADE_HERE : new Set<string>()
  const walk = (folder: string, under: string): void => {
    for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (entry.name.startsWith('.') || (under === '' && NOT_RUN.has(entry.name)) || entry.name === 'node_modules' || made.has(`${under}${entry.name}`)) continue
      const path = join(folder, entry.name)
      if (entry.isDirectory()) walk(path, `${under}${entry.name}/`)
      else if (entry.isFile()) hash.update(`${under}${entry.name}\0${createHash('sha256').update(readFileSync(path)).digest('hex')}\n`)
    }
  }
  walk(root, '')
  return hash.digest('hex')
}

/** What a module's address carries so that Node loads it again once the file is another one. */
export const moduleStamp = (file: string): string => {
  const { size, mtimeMs } = statSync(file)
  return `${String(size)}-${String(mtimeMs)}`
}
