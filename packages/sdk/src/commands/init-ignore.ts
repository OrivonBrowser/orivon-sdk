// What `init` writes into a project's .gitignore. A folder it makes, such as the out folder, is one line, `<folder>/`. The SDK's working folder
// is two, `.orivon/*` and `!.orivon/visitor-page/`: git keeps the visitor page's pictures, which `init` writes there for the project, and ignores
// the rest. A line that ignores `.orivon/` whole becomes those two, since git cannot take back a file under a folder it ignores whole. A
// .gitignore is edited only where the project has one.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { STATE_FOLDER } from '../project-settings.ts'

const IGNORE_FILE = '.gitignore'
/** The folder of the visitor page's pictures, which `init` writes and git keeps. */
export const INVITE_FOLDER = `${STATE_FOLDER}/visitor-page`
/** The lines that ignore the working folder but for the visitor page's pictures. */
export const STATE_LINES: readonly string[] = [`${STATE_FOLDER}/*`, `!${INVITE_FOLDER}/`]

const linesOf = (text: string): string[] => text.split(/\r?\n/).map((line) => line.trim())
/** The four ways a line names `folder` whole: with or without a leading and a trailing `/`. */
const wholeForms = (folder: string): string[] => [folder, `/${folder}`, `${folder}/`, `/${folder}/`]

/** Those of `folders` a .gitignore of the text `text` does not name: the working folder is named by its `*` line too. */
export function unignored (text: string, folders: readonly string[]): string[] {
  const lines = linesOf(text)
  const named = (folder: string): string[] => [...wholeForms(folder), ...(folder === STATE_FOLDER ? [`${folder}/*`, `/${folder}/*`] : [])]
  return folders.filter((folder) => !named(folder).some((form) => lines.includes(form)))
}

/** The lines that ignore each of `folders`: `<folder>/`, and the two of the working folder. */
export const ignoreLinesOf = (folders: readonly string[]): string[] => folders.flatMap((folder) => (folder === STATE_FOLDER ? [...STATE_LINES] : [`${folder}/`]))

/** Adds the lines of each of `folders` the project's .gitignore does not name to it, when it has one; the lines it added. */
export function ignoreFolders (root: string, folders: readonly string[]): string[] {
  const path = join(root, IGNORE_FILE)
  if (!existsSync(path)) return []
  const text = readFileSync(path, 'utf8')
  const added = ignoreLinesOf(unignored(text, folders))
  if (added.length > 0) writeFileSync(path, `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${added.map((line) => `${line}\n`).join('')}`)
  return added
}

/**
 * `text` with each line that ignores the working folder whole made the two lines that keep the visitor page's pictures, written from the root
 * where the line was, and the exception put after a `*` line that has none; undefined when it needs no change.
 */
export function keepingInvite (text: string): string | undefined {
  const lines = text.split(/(?<=\n)/)
  const kept = linesOf(text).some((line) => wholeForms(`!${INVITE_FOLDER}`).includes(line) || wholeForms(`!/${INVITE_FOLDER}`).includes(line))
  let changed = false
  const next = lines.flatMap((raw) => {
    const line = raw.trim()
    const end = raw.endsWith('\r\n') ? '\r\n' : '\n'
    const root = line.startsWith('/') ? '/' : ''
    if (wholeForms(STATE_FOLDER).includes(line) || (!kept && line === `${root}${STATE_FOLDER}/*`)) {
      changed = true
      return [`${root}${STATE_FOLDER}/*${end}`, `!${root}${INVITE_FOLDER}/${raw.endsWith('\n') ? end : ''}`]
    }
    return [raw]
  })
  return changed ? next.join('') : undefined
}

/** Makes the project's .gitignore keep the visitor page's pictures (`keepingInvite`), or names that it would with `dry`; whether it needs to. */
export function keepInvite (root: string, dry: boolean): boolean {
  const path = join(root, IGNORE_FILE)
  if (!existsSync(path)) return false
  const next = keepingInvite(readFileSync(path, 'utf8'))
  if (next === undefined) return false
  if (!dry) writeFileSync(path, next)
  return true
}
