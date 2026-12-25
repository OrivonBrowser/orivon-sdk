// Whether the bundler that makes a site's pages is one a plugin's replacements reach. The SDK's own bundler and the Vite it
// runs are; a project's own command is when its bundler's configuration carries the plugin of `orivon-sdk`, which is looked
// for in the configuration files, the scripts the commands name and the files those import. Turbopack takes no replacement
// by a module that loads the package it stands for. Where one is not reached, the site holds the real package.
import { readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve } from 'node:path'
import { loadsIn } from '../detect/loads.ts'
import { isFields } from '../findings.ts'
import { makingOf } from '../project.ts'
import type { Project } from '../project.ts'
import { loadsItself } from './next-replaced.ts'
import type { Replaced } from './replaced.ts'

const PLUGIN_SPECIFIERS = new Set(['orivon-sdk/vite', 'orivon-sdk/webpack', 'orivon-sdk/next', 'orivon-sdk/esbuild'])
const BUNDLERS = ['vite', 'webpack', 'next', 'nuxt', 'astro', 'svelte', 'rollup']
const EXTENSIONS = ['ts', 'mts', 'js', 'mjs', 'cts', 'cjs']
const TRIED = ['', '.ts', '.mts', '.js', '.mjs', '.cjs', '/index.js']
const SCRIPT = /\.[mc]?[jt]s$/

/** Why the page's bundler leaves an import as it is. */
export type Unreached = 'line' | 'turbopack'

const isFile = (path: string): boolean => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** The words of the commands that make the pages, an `npm run` script's own among them. */
function commandWords (project: Project, commands: readonly string[]): string[] {
  const scripts = isFields(project.packageJson?.['scripts']) ? project.packageJson['scripts'] : {}
  const words = commands.flatMap((command) => command.split(/\s+/))
  const named = words.flatMap((word) => (typeof scripts[word] === 'string' ? (scripts[word] as string).split(/\s+/) : []))
  return [...words, ...named]
}

/** Whether a file of `starts`, or one it imports by a relative path, loads a plugin of `orivon-sdk`. */
function carries (starts: readonly string[]): boolean {
  const queue = starts.filter(isFile)
  const seen = new Set(queue)
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    for (const { specifier } of loadsIn(readFileSync(file, 'utf8'))) {
      if (PLUGIN_SPECIFIERS.has(specifier)) return true
      if (!specifier.startsWith('.')) continue
      const at = resolve(dirname(file), specifier)
      const found = TRIED.map((extension) => `${at}${extension}`).find(isFile)
      if (found === undefined || seen.has(found)) continue
      seen.add(found)
      queue.push(found)
    }
  }
  return false
}

/** Whether `next build` runs Turbopack with these words: the default of Next.js 16, and asked for before it. */
function turbopack (project: Project, words: readonly string[]): boolean {
  if (words.includes('--webpack')) return false
  if (words.includes('--turbopack') || words.includes('--turbo')) return true
  try {
    const manifest: unknown = JSON.parse(readFileSync(createRequire(join(project.dir, 'package.json')).resolve('next/package.json'), 'utf8'))
    return isFields(manifest) && Number.parseInt(String(manifest['version']), 10) >= 16
  } catch {
    return false
  }
}

/** Each name of `replaced` that stays the real package in the pages of `project`, with why; empty where the bundler replaces all. */
export function unreachedInPages (project: Project, replaced: Replaced): Map<string, Unreached> {
  const unreached = new Map<string, Unreached>()
  // An Electron app's pages are bundled by the SDK, from what its own command wrote where it has one.
  if (replaced.names.length === 0 || project.settings.electron !== undefined || project.settings.site !== undefined) return unreached
  const making = makingOf(project)
  if (making === undefined || (making.maker !== 'command' && making.maker !== 'next')) return unreached
  const words = commandWords(project, [making.build?.command ?? '', making.start?.command ?? ''])
  const next = making.maker === 'next' || words.includes('next')
  if (making.maker === 'command') {
    const configs = BUNDLERS.flatMap((bundler) => EXTENSIONS.map((extension) => `${bundler}.config.${extension}`))
    const starts = [...configs, ...words.filter((word) => SCRIPT.test(word))].map((file) => resolve(project.dir, file))
    if (!carries(starts)) return new Map(replaced.names.map((name) => [name, 'line']))
  }
  if (!next || !turbopack(project, words)) return unreached
  for (const name of replaced.names) {
    const row = replaced.rowOf(name)
    if (row !== undefined && (relative(project.dir, row.file).startsWith('..') || loadsItself(row.file, name))) unreached.set(name, 'turbopack')
  }
  return unreached
}
