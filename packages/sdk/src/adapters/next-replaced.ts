// What Turbopack is told of the imports a project's plugins replace (`replaced.ts`): an alias for a page, to the module's
// path from the project's folder. An alias holds wherever the name is loaded and asks no importer, so two cases cannot be an
// alias and are said instead: a module that loads the package it stands for, which would answer itself, and one outside the
// project, which Turbopack does not read.
import { readFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { loadsIn } from '../detect/loads.ts'
import * as words from '../words.ts'
import { majorFrom } from './replaced.ts'
import type { Replaced } from './replaced.ts'

const EXTENSIONS = ['', '.js', '.mjs', '.cjs', '/index.js']

/** Whether `file`, or a module it reaches by a relative path, loads `name`. */
export function loadsItself (file: string, name: string, seen = new Set<string>()): boolean {
  if (seen.has(file)) return false
  seen.add(file)
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return false
  }
  return loadsIn(text).some(({ specifier }) => {
    if (specifier === name) return true
    if (!specifier.startsWith('.')) return false
    const at = resolve(dirname(file), specifier)
    return EXTENSIONS.some((extension) => loadsItself(`${at}${extension}`, name, seen))
  })
}

/** The aliases of `resolveAlias` for `replaced` in the project in `project`; `say` is told each import Turbopack cannot be given. */
export function turbopackAliases (replaced: Replaced, project: string, say: (line: string) => void = (line) => { console.warn(line) }): Record<string, { browser: string }> {
  const alias: Record<string, { browser: string }> = {}
  for (const name of replaced.names) {
    const row = replaced.rowOf(name)
    if (row === undefined) continue
    // `since` is read for the project's own copy of the package: an alias has no other.
    if (row.since !== undefined && !((majorFrom(name, join(project)) ?? -1) >= row.since)) continue
    const path = relative(project, row.file)
    if (path.startsWith('..') || isAbsolute(path)) say(words.turbopackOutside(row.plugin, name))
    else if (loadsItself(row.file, name)) say(words.turbopackWraps(row.plugin, name))
    else alias[name] = { browser: `./${path.split(sep).join('/')}` }
  }
  return alias
}
