// The processes an Electron app's main process, preload or processes start with `utilityProcess.fork` that `electron.processes`
// does not list: in Orivon the start throws for a file that is not a listed process, and `build` would pass in silence. A fork is
// a call detection's crawl finds in the project's own code; its path is the call's first argument as a read of a file's path is
// read (`file-reads.ts`). A path is looked up in `electron.processes` as the shim looks a fork up when the app runs: a file
// under the app's folder names the key equal to its path, or one that differs only by its script extension; a file under main's
// folder names every key that is that file, in whichever folder its source is. A path with one or more values that lie inside the
// project is said for each that no key names; one outside the project is left unsaid, as is one the code builds as it runs, unless
// no process is listed, when it is said with no file to name.
import { join, posix, relative, sep } from 'node:path'
import type { Finding } from '../findings.ts'
import { warning } from '../findings.ts'
import type { ElectronSettings, Project } from '../project.ts'
import * as words from '../words.ts'
import { APP_PATH, mainPlaceOf } from './app.ts'
import { crawlApp, projectPathOf, readSites, valuesOf } from './file-reads.ts'

/** A fork of the project's own code whose file `electron.processes` does not list. */
export interface UnlistedFork {
  /** From the project's folder: the file the fork starts. Null where the code builds the path as it runs, and no process is listed. */
  path: string | null
  /** From the project's folder, as a use names it. */
  file: string
  line: number
}

const FORKS = { electron: ['utilityProcess.fork'] } as const
const SCRIPT_EXTENSION = /\.(?:[cm]?[jt]s|[jt]sx)$/

const stem = (path: string): string => path.replace(SCRIPT_EXTENSION, '')

/** Whether a key of `electron.processes` names the file at `path`, from the app's folder, as the shim finds a fork's file. */
function listed (keys: readonly string[], path: string, mainFolder: string): boolean {
  const names = keys.map((key) => posix.normalize(key))
  if (names.includes(path)) return true
  if (SCRIPT_EXTENSION.test(path) && names.some((key) => SCRIPT_EXTENSION.test(key) && stem(key) === stem(path))) return true
  const underMain = path.startsWith(`${mainFolder}/`) ? path.slice(mainFolder.length + 1) : mainFolder === '' ? path : undefined
  if (underMain === undefined || !SCRIPT_EXTENSION.test(underMain)) return false
  const name = stem(underMain)
  return names.some((key) => SCRIPT_EXTENSION.test(key) && (stem(key) === name || stem(key).endsWith(`/${name}`)))
}

/** The forks among the uses of the app `electron` of `project`, as the crawl of its own files finds them, that no key of `electron.processes` names. */
export function unlistedForks (project: Project, electron: ElectronSettings): UnlistedFork[] {
  try {
    const { uses, trees } = crawlApp(project, electron)
    const place = mainPlaceOf(project, electron)
    const mainFolder = relative(project.dir, join(project.dir, place.mainDirname.slice(APP_PATH.length))).split(sep).join('/')
    const keys = electron.processes ?? []
    const found: UnlistedFork[] = []
    for (const { site, values } of valuesOf(project.dir, readSites(project.dir, trees, uses, FORKS), place)) {
      if (values.length === 0) {
        if (keys.length === 0) found.push({ path: null, file: site.file, line: site.line })
        continue
      }
      for (const path of new Set(values.map((value) => projectPathOf(project.dir, value)))) {
        if (path !== undefined && !listed(keys, path, mainFolder)) found.push({ path, file: site.file, line: site.line })
      }
    }
    return found
  } catch {
    // A warning the crawl cannot give is no warning: the build goes on as it would without it.
    return []
  }
}

/** The warnings `build` prints for `forks`, each at the line of its fork. */
export const forkFindings = (forks: readonly UnlistedFork[]): Finding[] =>
  forks.map((fork) => warning(`${fork.file}:${String(fork.line)}`, fork.path === null ? words.electronForkUnread : words.electronUnlistedFork(fork.path)))
