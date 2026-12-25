// `init` in an Electron app: a project whose package.json depends on `electron` and names a `main`. It finds the keys of
// the `electron` block of orivon.json, each from where the app itself keeps it:
// - `main`: the source a bundler config or tsconfig.json builds into package.json's `main`, else that file itself;
// - `preload`: the file main names in `webPreferences.preload` (its source, when a config builds it), else the entry of a
//   bundler config made for a preload;
// - `page`: the HTML file main's window loads, else the page a bundler config writes (the one beside the built main when
//   there are several);
// - `build`: the widest script that builds the page and packages nothing; `start`: a script that serves the page with its
//   bundler's dev server (`init-electron-scripts.ts`).
// The reading is `init-electron-find.ts`, loaded only for an Electron app. This file prints the "Electron app found" block,
// with a row that says what to write by hand for a key it cannot find, and writes orivon.json with the `electron` block and
// what the visitor page shows of the app (`init-visitor.ts`, which also writes the pictures and may edit .gitignore); it edits
// no other file. A file main or the preload reads from the app's folder is then named, with the entry of `electron.files`
// that ships it (`electron/file-reads.ts`).
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { columns } from '../detect/table.ts'
import { hint, problem } from '../findings.ts'
import type { Fields } from '../findings.ts'
import { hasDependency } from '../framework-detect.ts'
import type { Io } from '../main.ts'
import { DEFAULTS } from '../project-settings.ts'
import * as words from '../words.ts'
import type { Found } from './init-electron-find.ts'
import { inviteProject } from './init-visitor.ts'

const DESKTOP_OUT = 'dist'

/** Whether `pkg` is an Electron app's: it depends on `electron` and names a `main`. */
export const isElectronApp = (pkg: Fields): boolean => hasDependency(pkg, 'electron') && typeof pkg['main'] === 'string' && pkg['main'].trim() !== ''

/** The rows of the "Electron app found" block. */
function rowsOf (found: Found): string[][] {
  const none = words.electronNoneFound
  const rows = words.ELECTRON_ROWS
  const inDist = [found.named, found.preload?.built, found.page].some((path) => path !== undefined && (path === DESKTOP_OUT || path.startsWith(`${DESKTOP_OUT}/`)))
  return [
    found.main === undefined ? [rows.main, none, words.electronMainByHand(found.named)] : [rows.main, found.main.path, ...(found.main.handlers === 0 ? [] : [words.electronHandlers(found.main.handlers)])],
    found.preload !== undefined ? [rows.preload, found.preload.path, ...(found.preload.exposed.length === 0 ? [] : [words.electronExposed(found.preload.exposed)])]
      : [rows.preload, none, ...(found.preloadUnread === undefined ? [] : [words.electronPreloadByHand(found.preloadUnread.file, found.preloadUnread.line)])],
    found.page === undefined ? [rows.page, none, found.servedOver === undefined ? words.electronPageByHand : words.electronPageOwnScheme(found.servedOver.scheme, found.servedOver.page)] : [rows.page, found.page],
    found.build !== undefined ? [rows.build, found.build] : [rows.build, none, ...(found.page !== undefined && found.pageBuilt ? [words.electronBuildByHand(found.page)] : [])],
    found.start === undefined ? [rows.start, none] : [rows.start, found.start.command, found.start.address],
    [rows.output, `${DEFAULTS.electronOut}/`, ...(inDist ? [words.electronOutBeside] : [])]
  ]
}

/** The text of orivon.json: the `electron` block alone, with the keys init found. */
function projectText (found: Found): string {
  const electron = {
    ...(found.main === undefined ? {} : { main: found.main.path }),
    ...(found.preload === undefined ? {} : { preload: found.preload.path }),
    ...(found.page === undefined ? {} : { page: found.page }),
    ...(found.build === undefined ? {} : { build: found.build }),
    ...(found.start === undefined ? {} : { start: found.start.command })
  }
  return `${JSON.stringify({ electron }, null, 2)}\n`
}

/**
 * `init` in the project at `root` when it is an Electron app: what it found, then orivon.json written; the exit code, 1 when
 * `main` or `page` is left to write by hand. Undefined for a project that is not one, which init goes on with as any other.
 */
export function initElectron (root: string, pkg: Fields, files: readonly string[], io: Io): Promise<number> | undefined {
  return isElectronApp(pkg) ? initApp(root, pkg, files, io) : undefined
}

async function initApp (root: string, pkg: Fields, files: readonly string[], io: Io): Promise<number> {
  const { findElectron } = await import('./init-electron-find.ts')
  const found = findElectron(root, pkg, files)
  for (const line of [words.ELECTRON_FOUND, ...columns(rowsOf(found))]) io.out(line)
  const invited: string[] = []
  try {
    writeFileSync(join(root, words.PROJECT_FILE), projectText(found), { flag: 'wx' })
    inviteProject(root, { ...io, out: (line) => invited.push(line) })
  } catch (error) {
    io.out(words.findingLine(problem(root, words.initCannotWrite((error as Error).message))))
    return 1
  }
  io.out(words.electronWrote)
  for (const read of found.unlisted) io.out(words.findingLine(hint(`${read.file}:${String(read.line)}`, words.electronUnlistedRead(read.path))))
  for (const line of invited) io.out(line)
  return found.main === undefined || found.page === undefined ? 1 : 0
}
