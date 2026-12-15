// The files an Electron app's main process, preload and processes read from the app's own folder by a path their code writes
// out, and that `electron.files` does not list: in Orivon such a file is not in the app's folder, and the read fails with an
// error that names no file. A read is a use detection's crawl finds in the project's own code (`readFile`, `readFileSync` or
// `createReadStream` of `fs`, `readFile` of `fs/promises`); its path is the call's first argument as `pathsOf` reads a path:
// `__dirname` as the SDK's bundle answers it (the folder of the built main for an app its own build bundles, else each file's
// own), `app.getAppPath()` and `process.cwd()` (the app's folder), `process.resourcesPath` (the folder above it), with
// `path.join`, `path.resolve`, a template, a `+` and the constants of the file. A `?:` on `process.env.NODE_ENV` takes the side
// of "production", which every bundle of the app is made with. A path is said only where it has one value and is a file of the
// project outside `node_modules` that no entry of `electron.files` covers; any other read is left unsaid. The calls that start
// a process are found the same way (`process-forks.ts`), and read their path as a read of a file is read.
import { realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, posix, relative, sep } from 'node:path'
import ts from 'typescript'
import { pathsOf } from '../commands/init-electron-paths.ts'
import { crawl } from '../detect/crawl.ts'
import type { Entry } from '../detect/entries.ts'
import { projectResolver } from '../detect/resolve.ts'
import { scopesOf } from '../detect/scope.ts'
import type { Use } from '../detect/types.ts'
import type { ElectronSettings, Project } from '../project.ts'
import { APP_PATH, mainPlaceOf } from './app.ts'
import type { MainPlace } from './app.ts'

/** The members of a module that a use names, by module. */
export type Members = Readonly<Record<string, readonly string[]>>
/** The members that read a file by its path. */
const READS: Members = { 'fs': ['readFile', 'readFileSync', 'createReadStream'], 'fs/promises': ['readFile'] }
/** What `process.resourcesPath` stands for while a path is read: no folder of this computer, so only its `app` folder comes back to the project. */
const RESOURCES = '/\0resources'
const PRODUCTION = 'production'

/** A call of the main process, the preload or a process that reads a file or starts a process, with the argument that names it. */
export interface ReadSite {
  /** From the project's folder, as a use names it. */
  file: string
  line: number
  role: Use['role']
  argument: ts.Expression
}

/** A file of the project such a call reads, which `electron.files` does not list, at the first place that reads it. */
export interface UnlistedRead {
  /** From the project's folder: the entry to add to `electron.files`. */
  path: string
  file: string
  line: number
}

function isFile (path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

function real (path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

/** Each call of `tree`, by the line and column a use of it names: its member's name, or the name it calls. */
function callsOf (tree: ts.SourceFile): Map<string, ts.CallExpression> {
  const calls = new Map<string, ts.CallExpression>()
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression
      const at = ts.isPropertyAccessExpression(callee) ? callee.name : ts.isElementAccessExpression(callee) ? callee.argumentExpression : ts.isIdentifier(callee) ? callee : undefined
      if (at !== undefined) {
        const { line, character } = tree.getLineAndCharacterOfPosition(at.getStart(tree))
        calls.set(`${String(line + 1)}:${String(character + 1)}`, node)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return calls
}

/** The calls of `members` among `uses` (the reads of a file, unless the caller says), which a crawl of the project at `dir` took from `trees` (by absolute path), with their argument. */
export function readSites (dir: string, trees: ReadonlyMap<string, ts.SourceFile>, uses: readonly Use[], members: Members = READS): ReadSite[] {
  const realDir = real(dir)
  const shown = (file: string): string => relative(file.startsWith(`${realDir}${sep}`) && !file.startsWith(`${dir}${sep}`) ? realDir : dir, file).split(sep).join('/')
  const byFile = new Map([...trees].map(([file, tree]) => [shown(file), tree]))
  const indexed = new Map<string, Map<string, ts.CallExpression>>()
  const sites: ReadSite[] = []
  for (const use of uses) {
    if (use.role === 'page' || !use.own || use.member === null || !(members[use.module]?.includes(use.member) ?? false)) continue
    const tree = byFile.get(use.file)
    if (tree === undefined) continue
    const calls = indexed.get(use.file) ?? callsOf(tree)
    indexed.set(use.file, calls)
    const argument = calls.get(`${String(use.line)}:${String(use.column)}`)?.arguments[0]
    if (argument !== undefined && !ts.isSpreadElement(argument)) sites.push({ file: use.file, line: use.line, role: use.role, argument })
  }
  return sites
}

/** `process.env.NODE_ENV`, as written. */
const isNodeEnv = (node: ts.Expression): boolean =>
  ts.isPropertyAccessExpression(node) && node.name.text === 'NODE_ENV' && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'env' &&
  ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'process'

/** Whether `condition` holds in a bundle made with `process.env.NODE_ENV` "production": a comparison of it with a string, or the negation of one; undefined for any other. */
function inProduction (condition: ts.Expression): boolean | undefined {
  let at = condition
  while (ts.isParenthesizedExpression(at)) at = at.expression
  if (ts.isPrefixUnaryExpression(at) && at.operator === ts.SyntaxKind.ExclamationToken) {
    const holds = inProduction(at.operand)
    return holds === undefined ? undefined : !holds
  }
  if (!ts.isBinaryExpression(at)) return undefined
  const kind = at.operatorToken.kind
  const equal = kind === ts.SyntaxKind.EqualsEqualsEqualsToken || kind === ts.SyntaxKind.EqualsEqualsToken
  if (!equal && kind !== ts.SyntaxKind.ExclamationEqualsEqualsToken && kind !== ts.SyntaxKind.ExclamationEqualsToken) return undefined
  const other = isNodeEnv(at.left) ? at.right : isNodeEnv(at.right) ? at.left : undefined
  if (other === undefined || !(ts.isStringLiteral(other) || ts.isNoSubstitutionTemplateLiteral(other))) return undefined
  return (other.text === PRODUCTION) === equal
}

/** Whether an entry of `electron.files` covers `path`: the path itself, a folder above it, or the app's whole folder. */
const covered = (files: readonly string[], path: string): boolean =>
  files.map((entry) => posix.normalize(entry).replace(/\/+$/, '')).some((entry) => entry === '.' || entry === path || path.startsWith(`${entry}/`))

/** What `value`, a path a site's argument stands for, is from the project's folder: undefined for one outside it, in a package, or no path at all. */
export function projectPathOf (dir: string, value: string): string | undefined {
  const written = value.split(sep).join('/')
  const path = written.startsWith(`${RESOURCES}/app/`) ? written.slice(`${RESOURCES}/app/`.length) : relative(dir, value).split(sep).join('/')
  return path === '' || path === '..' || path.startsWith('../') || isAbsolute(path) || path.split('/').includes('node_modules') ? undefined : path
}

/**
 * The paths each of `sites` stands for, as `pathsOf` reads them. `place` says what `__dirname` answers in main and the preload; a
 * process reads its own file's folder.
 */
export function valuesOf (dir: string, sites: readonly ReadSite[], place: MainPlace): { site: ReadSite, values: string[] }[] {
  const mainFolder = join(dir, place.mainDirname.slice(APP_PATH.length))
  return sites.map((site) => {
    const dirname = site.role !== 'process' && place.dirname === 'main-folder' ? mainFolder : join(dir, posix.dirname(site.file))
    return { site, values: pathsOf(site.argument, { dirname, root: dir, scopes: scopesOf(), resources: RESOURCES, decide: inProduction }) }
  })
}

/** The files of the project at `dir` that `sites` read and `files` (`electron.files`) does not cover, each once, at its first place. */
export function unlistedOf (dir: string, sites: readonly ReadSite[], place: MainPlace, files: readonly string[]): UnlistedRead[] {
  const found = new Map<string, UnlistedRead>()
  for (const { site, values } of valuesOf(dir, sites, place)) {
    const path = values.length === 1 && values[0] !== undefined ? projectPathOf(dir, values[0]) : undefined
    if (path === undefined || found.has(path) || covered(files, path) || !isFile(join(dir, path))) continue
    found.set(path, { path, file: site.file, line: site.line })
  }
  return [...found.values()]
}

/** What a crawl of the parts of the Electron app `electron` of `project` found, in the project's own files: the uses and the trees they were read from. */
export function crawlApp (project: Project, electron: ElectronSettings): { uses: Use[], trees: Map<string, ts.SourceFile> } {
  const roles: [string | undefined, Use['role']][] = [[electron.main, 'main'], [electron.preload, 'preload'], ...(electron.processes ?? []).map((path): [string, Use['role']] => [path, 'process'])]
  const entries: Entry[] = roles.flatMap(([path, role]) => (path !== undefined && isFile(join(project.dir, path)) ? [{ file: join(project.dir, path), role, package: null }] : []))
  const trees = new Map<string, ts.SourceFile>()
  const { uses } = crawl(entries, { dir: project.dir, resolver: projectResolver(project.dir), packages: false, trees })
  return { uses, trees }
}

/** The files the Electron app `electron` of `project` reads from its own folder that `electron.files` does not list, as its parts are now. */
export function unlistedReads (project: Project, electron: ElectronSettings): UnlistedRead[] {
  try {
    const { uses, trees } = crawlApp(project, electron)
    return unlistedOf(project.dir, readSites(project.dir, trees, uses), mainPlaceOf(project, electron), electron.files ?? [])
  } catch {
    // A hint the crawl cannot give is no hint: the build goes on as it would without it.
    return []
  }
}
