// The files a Parcel project's build starts from: the files its build command names (`parcel build index.html`, any flags
// after them left aside), else the `source` of `package.json`, a string or a list, and each `targets` entry's own `source`, as
// Parcel's own entry resolution takes them. A page is read for its scripts and a script is read as it is. An entry that is a
// pattern (`src/*.html`) names files by what is on disk, which detection does not expand: the project is then left unread, with a
// warning that names where the pattern is written. A project that names no entry has nothing to read.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'
import { lineOf } from './entries.ts'
import { makingOf } from '../project.ts'
import type { Project } from '../project.ts'
import * as words from '../words.ts'

const ENTRY = /\.(?:html?|[cm]?[jt]s|[jt]sx)$/i
const PAGE = /\.html?$/i
const GLOB = /[*?[\]{}]/
const SUBCOMMANDS = new Set(['build', 'serve', 'watch'])
const SEPARATORS = new Set(['&&', '||', ';', '|'])

/** What the reading gives: the pages and the scripts the build starts from, or why the project is left unread. */
export type ParcelSources = { pages: string[], scripts: string[] } | { unread: { text: string, file: string, line: number } }

const isFile = (path: string): boolean => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** The arguments `parcel` is given in `command`, up to the next command, after its subcommand. */
function argumentsOf (command: string): string[] {
  const parts = command.split(/\s+/).filter((part) => part !== '')
  const at = parts.findIndex((part) => /(?:^|[\\/])parcel(?:\.js)?$/.test(part))
  if (at === -1) return []
  const rest = parts.slice(at + 1)
  const end = rest.findIndex((word) => SEPARATORS.has(word))
  const own = end === -1 ? rest : rest.slice(0, end)
  return own.filter((word, index) => !(index === 0 && SUBCOMMANDS.has(word)) && !word.startsWith('-'))
}

/** The entries `package.json` names: its `source`, and the `source` of each target. */
function sourcesOf (pkg: Record<string, unknown> | null): string[] {
  const list = (value: unknown): string[] => (typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string') : [])
  const targets = typeof pkg?.['targets'] === 'object' && pkg['targets'] !== null ? Object.values(pkg['targets']) : []
  return [...list(pkg?.['source']), ...targets.flatMap((target) => list(typeof target === 'object' && target !== null ? (target as Record<string, unknown>)['source'] : undefined))]
}

/** The files the Parcel project's build starts from. */
export function parcelSources (project: Project): ParcelSources {
  const command = makingOf(project)?.build?.command
  const named = command === undefined ? [] : argumentsOf(command)
  const files = named.filter((word) => !GLOB.test(word)).map((word) => resolve(project.dir, word)).filter((file) => ENTRY.test(file) && isFile(file))
  const own = project.file === null ? 'orivon.json' : relative(project.dir, project.file).split(sep).join('/')
  const pattern = named.find((word) => GLOB.test(word) && ENTRY.test(word))
  if (pattern !== undefined && project.file !== null) return { unread: { text: words.detectionEntryUnread(pattern), file: own, line: lineOf(readFileSync(project.file, 'utf8'), '"command"') } }
  if (files.length === 0) {
    const sources = sourcesOf(project.packageJson)
    const globbed = sources.find((source) => GLOB.test(source))
    if (globbed !== undefined) {
      const text = existsSync(resolve(project.dir, 'package.json')) ? readFileSync(resolve(project.dir, 'package.json'), 'utf8') : ''
      return { unread: { text: words.detectionEntryUnread(globbed), file: 'package.json', line: lineOf(text, '"source"') } }
    }
    files.push(...sources.map((source) => resolve(project.dir, source)).filter((file) => ENTRY.test(file) && isFile(file)))
  }
  return { pages: files.filter((file) => PAGE.test(file)), scripts: files.filter((file) => !PAGE.test(file)) }
}
