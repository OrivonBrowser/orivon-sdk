// The files of an Electron app's folder that `init` reads besides the ones package.json leads to: the bundler configs wherever
// the app keeps them, the main process by what it does where no config says what it is built from, and the HTML files.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, extname, join, posix } from 'node:path'
import type ts from 'typescript'
import { projectResolver } from '../detect/resolve.ts'
import { parseSource } from '../detect/source.ts'
import { isFields } from '../findings.ts'
import type { Fields } from '../findings.ts'
import { hasDependency } from '../framework-detect.ts'
import { moduleOf } from './init-electron-eval.ts'
import type { Module, Program } from './init-electron-eval.ts'

const MAX_DEPTH = 6
const MAX_FILES = 20_000
const MAX_BYTES = 2_000_000
const SKIPPED = new Set(['node_modules', '.git', '.orivon', '.github', '.vscode', '.idea', '.yarn', '.husky', 'coverage', 'release-builds', 'Pods', 'target', 'vendor'])
const CODE = /\.[cm]?[jt]sx?$/
const TYPES = /\.d\.[cm]?ts$/
/** Folders that hold no part of the app itself. */
export const APART = /(?:^|\/)(?:tests?|__tests__|e2e|specs?|examples?|fixtures?|docs?|website|demos?|\.?storybook|benchmarks?|templates?)\//i
const WRITTEN = /(?:^|\/)(?:dist|build|out|release|public|static|assets)\//
const TAKES_ELECTRON = /['"]electron(?:\/main)?['"]/
const WAITS = /\bwhenReady\b|\.(?:on|once)\(\s*['"](?:ready|window-all-closed|activate)['"]/
const OPENS = /\bnew\s+(?:\w+\.)?BrowserWindow\b/
/** Words of a path that say nothing of which file it is. */
const PLAIN = new Set(['', 'dist', 'build', 'out', 'lib', 'src', 'source', 'app', 'release', 'bundle', 'prod', 'dev', 'index'])

/** Every file below `root` to a few folders deep, project-relative and posix, the nearest first; packages and the state of tools are left out. */
export function appFiles (root: string, deepest = MAX_DEPTH): string[] {
  const found: string[] = []
  let level = ['']
  for (let depth = 0; depth <= deepest && level.length > 0 && found.length < MAX_FILES; depth += 1) {
    const next: string[] = []
    for (const folder of level) {
      let entries
      try {
        entries = readdirSync(join(root, folder), { withFileTypes: true })
      } catch {
        continue
      }
      for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
        const path = folder === '' ? entry.name : `${folder}/${entry.name}`
        if (entry.isDirectory() && !SKIPPED.has(entry.name)) next.push(path)
        else if (entry.isFile()) found.push(path)
      }
    }
    level = next
  }
  return found.slice(0, MAX_FILES)
}

/** The text of the file at `path`; undefined for one that cannot be read or is too large to be code a person wrote. */
export function textOf (path: string): string | undefined {
  try {
    return statSync(path).size > MAX_BYTES ? undefined : readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

/** The modules of the project in `root`, each parsed once (`trees` holds the ones already parsed), `__dirname` in each what `dirnameOf` says. */
export function programOf (root: string, globals: ReadonlyMap<string, string>, dirnameOf: (file: string) => string, trees: ReadonlyMap<string, ts.SourceFile> = new Map()): Program & { open: (file: string) => Module | undefined } {
  const resolver = projectResolver(root)
  const modules = new Map<string, Module | undefined>()
  const open = (file: string): Module | undefined => {
    if (modules.has(file)) return modules.get(file)
    const known = trees.get(file)
    const text = known !== undefined || !CODE.test(file) ? undefined : textOf(file)
    const tree = known ?? (text === undefined ? undefined : parseSource(text, file))
    const made = tree === undefined ? undefined : moduleOf(file, tree, dirnameOf(file))
    modules.set(file, made)
    return made
  }
  return {
    root,
    globals,
    open,
    load (specifier, from) {
      const found = resolver.resolve(specifier, from, { side: 'node', packages: false })
      return found.kind === 'own' ? open(found.file) : undefined
    }
  }
}

const TASKS = /(?:^|\/)(?:grunt|gulp)file\.[cm]?[jt]s$/i
const LOADED = /(?:from\s*|require\(\s*|import\s*\(?\s*)['"](\.[^'"]*)['"]/g

/** Whether `file`, which package.json names as main, is not the source of it: the file of a task runner, or one that takes no `electron` and only loads files a build writes. */
export function onlyLeadsToMain (root: string, file: string): boolean {
  if (TASKS.test(file)) return true
  const text = textOf(join(root, file)) ?? ''
  if (TAKES_ELECTRON.test(text)) return false
  const loaded = [...text.matchAll(LOADED)].map((found) => join(root, dirname(file), found[1] ?? ''))
  const isThere = (path: string): boolean => ['', '.ts', '.js', '.mjs', '.cjs', '.mts', '/index.ts', '/index.js'].some((extension) => textOf(path + extension) !== undefined)
  return loaded.length > 0 && !loaded.some(isThere)
}

/**
 * The built main of the Electron app in `root`, from that folder: package.json's own, else the one of the package.json the app
 * is packaged with, kept in a folder of the app (`release/app/`, `app/`) and with no `electron` of its own. Undefined for a
 * project that is no Electron app.
 */
export function electronMainOf (root: string, pkg: Fields): string | undefined {
  if (!hasDependency(pkg, 'electron')) return undefined
  const own = pkg['main']
  if (typeof own === 'string' && own.trim() !== '') return own
  const packaged = appFiles(root, 3).filter((file) => file.endsWith('/package.json') && !APART.test(file)).flatMap((file) => {
    let read: unknown
    try {
      read = JSON.parse(textOf(join(root, file)) ?? '')
    } catch {
      return []
    }
    const main = isFields(read) && !hasDependency(read, 'electron') ? read['main'] : undefined
    return typeof main === 'string' && main.trim() !== '' ? [{ folder: dirname(file), main: main.trim() }] : []
  })
  const named = packaged.find((one) => /(?:^|\/)(?:app|desktop|electron|main)$/.test(one.folder))
  return named === undefined ? undefined : posix.join(named.folder, named.main)
}

/** The words of a path that say which file it is: its folders and its name, without the folders a build writes into. */
const wordsOf = (path: string): string[] => path.toLowerCase().replace(CODE, '').split(/[/.]/).filter((word) => !PLAIN.has(word))

/**
 * The source of the main process, told by what it does, where package.json's `main` (`named`) is not there and no config says what
 * it is built from: a file that takes `electron` and waits for the app to be ready. Undefined when two are as likely.
 */
export function mainByContent (root: string, named: string, files: readonly string[]): string | undefined {
  const wanted = wordsOf(named)
  const scored = files.filter((file) => CODE.test(file) && !TYPES.test(file) && !APART.test(file) && !/\.(?:test|spec)\.|(?:^|\/)test/i.test(file) && !WRITTEN.test(file)).flatMap((file) => {
    const text = textOf(join(root, file))
    if (text === undefined || !TAKES_ELECTRON.test(text) || !WAITS.test(text)) return []
    const own = wordsOf(file)
    const alike = wanted.filter((word) => own.includes(word)).length * 3 + (basename(file, extname(file)) === basename(named, extname(named)) ? 2 : 0)
    const usual = own.some((word) => /^(?:main|electron|background|desktop)$/.test(word)) ? 2 : 0
    return [{ file, score: alike + usual + (OPENS.test(text) ? 2 : 0) - dirname(file).split('/').length * 0.1 }]
  }).sort((a, b) => b.score - a.score)
  const [first, second] = scored
  return first === undefined || first.score === second?.score ? undefined : first.file
}
