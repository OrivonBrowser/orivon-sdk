// The files a server reads by path while it runs (`server.files`). They are copied into `.orivon/server/files`, each with
// its digest, and from there into the site under `orivon-server/` once its pages have been fitted, so none of them is ever
// rewritten: the digest the launcher hands the program is of the bytes the site serves.
import { createHash } from 'node:crypto'
import { cpSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { ForkedAnswer } from '../dev/proxy-forked.ts'
import { hint, problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { ProgramFile } from '../plugins/types.ts'
import type { Project } from '../project.ts'
import { contentTypeFor } from '../synced/content-type.ts'
import * as words from '../words.ts'
import { SERVER_FOLDER } from './settings.ts'

/** Where the server has the files of its project: its working folder. */
const APP_PATH = '/orivon/app'

/** The SDK's folder for a server in the project's state folder. */
export const serverState = (project: Project): string => join(project.stateDir, 'server')
const copies = (project: Project): string => join(serverState(project), 'files')

const urlOf = (path: string): string => `/${SERVER_FOLDER}/${path.split('/').map(encodeURIComponent).join('/')}`

/** Every plain file at or below `path` of the project, with what is left out said. */
function walk (root: string, path: string, found: string[], findings: Finding[]): void {
  const stat = lstatSync(join(root, path))
  if (stat.isFile()) found.push(path)
  else if (stat.isDirectory()) {
    for (const name of readdirSync(join(root, path)).sort()) {
      if (name.startsWith('.')) findings.push(warning(`${path}/${name}`, words.serverHidden(`${path}/${name}`)))
      else walk(root, `${path}/${name}`, found, findings)
    }
  } else findings.push(problem(path, words.serverSpecial(path)))
}

const TWIN = /\.(?:br|gz|zst)$/

/**
 * `found` without each compressed copy of another of its files: the server is on the visitor's own computer, so a smaller
 * answer saves nothing, and the site would carry the file twice. A copy that `server.files` names by itself stays.
 */
function withoutTwins (project: Project, found: readonly string[], findings: Finding[]): string[] {
  const all = new Set(found)
  const listed = new Set(project.settings.server?.files ?? [])
  const twins = found.filter((path) => TWIN.test(path) && all.has(path.replace(TWIN, '')) && !listed.has(path))
  if (twins.length > 0) {
    const bytes = twins.reduce((sum, path) => sum + statSync(join(project.dir, path)).size, 0)
    findings.push(hint(words.PROJECT_FILE, words.serverTwins(twins.length, bytes)))
  }
  const left = new Set(twins)
  return found.filter((path) => !left.has(path))
}

/** `server.files` copied into the state folder, and what `start()` is handed of them. */
export function collectServerFiles (project: Project): { files: ProgramFile[], findings: Finding[] } {
  const findings: Finding[] = []
  const found: string[] = []
  for (const path of project.settings.server?.files ?? []) {
    if (path.split('/').some((part) => part.startsWith('.'))) findings.push(problem(words.PROJECT_FILE, words.serverHidden(path)))
    else {
      try {
        // A link the project lists by name is followed; one found inside a folder is not.
        if (statSync(join(project.dir, path)).isFile()) found.push(path)
        else walk(project.dir, path, found, findings)
      } catch {
        findings.push(problem(words.PROJECT_FILE, words.serverNoFile(path)))
      }
    }
  }
  rmSync(copies(project), { recursive: true, force: true })
  if (findings.some((one) => one.level === 'problem')) return { files: [], findings }
  const files = withoutTwins(project, [...new Set(found)], findings).map((path) => {
    const bytes = readFileSync(join(project.dir, path))
    const to = join(copies(project), path)
    mkdirSync(dirname(to), { recursive: true })
    writeFileSync(to, bytes)
    return { path: `${APP_PATH}/${path}`, url: urlOf(path), sha256: createHash('sha256').update(bytes).digest('hex') }
  })
  return { files, findings }
}

/** The copies placed in the site staged at `dir`; how many. */
export function placeServerFiles (project: Project, dir: string): number {
  let count = 0
  try {
    cpSync(copies(project), join(dir, SERVER_FOLDER), { recursive: true, filter: (from) => { if (statSync(from).isFile()) count += 1; return true } })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  return count
}

/** Under `start`, the answer to a request for one of the files; none for any other path. They are answered as they are, never as pages. */
export function answerServerFile (project: Project, pathname: string): Promise<ForkedAnswer> | undefined {
  const under = `/${SERVER_FOLDER}/`
  if (project.settings.server === undefined || !pathname.startsWith(under)) return undefined
  let path: string
  try {
    path = decodeURIComponent(pathname.slice(under.length))
  } catch {
    return undefined
  }
  if (path.split('/').some((part) => part === '' || part === '.' || part === '..' || part.includes('\\'))) return undefined
  try {
    const bytes = readFileSync(join(copies(project), path))
    return Promise.resolve({ status: 200, text: '', bytes, type: contentTypeFor(path) })
  } catch {
    return undefined
  }
}
