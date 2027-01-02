// The calls of an Electron app's own code that read a file by its path or start a process, and what such a path stands for.
// The path is the call's first argument as `pathsOf` reads a path: `__dirname` as the SDK's bundle answers it (the folder of
// the built main for an app its own build bundles, else each file's own), `app.getAppPath()` and `process.cwd()` (the app's
// folder), `process.resourcesPath` (the folder above it), with `path.join`, `path.resolve`, a template, a `+` and the
// constants of the file. A `?:` on `process.env.NODE_ENV` takes the side of "production", which every bundle of the app is
// made with. The reads of files are packed by `auto-files.ts`, and the processes are looked up by `process-forks.ts`.
import { realpathSync, statSync } from 'node:fs'
import platform, { join, posix, relative, sep } from 'node:path'
import type { PlatformPath } from 'node:path'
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
/** What `process.resourcesPath` stands for while a path is read: no folder of this computer, so only its `app` folder comes back to the project. */
export const RESOURCES = '/\u0001resources'
const PRODUCTION = 'production'

/** A call of the main process, the preload or a process that reads a file or starts a process, with the argument that names it. */
export interface ReadSite {
  /** From the project's folder, as a use names it. */
  file: string
  line: number
  role: Use['role']
  argument: ts.Expression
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

/** The calls of `members` among `uses` (a page's only when `pages` says so), which a crawl of the project at `dir` took from `trees` (by absolute path), with their argument. */
export function readSites (dir: string, trees: ReadonlyMap<string, ts.SourceFile>, uses: readonly Use[], members: Members, pages = false): ReadSite[] {
  const realDir = real(dir)
  const shown = (file: string): string => relative(file.startsWith(`${realDir}${sep}`) && !file.startsWith(`${dir}${sep}`) ? realDir : dir, file).split(sep).join('/')
  const byFile = new Map([...trees].map(([file, tree]) => [shown(file), tree]))
  const indexed = new Map<string, Map<string, ts.CallExpression>>()
  const sites: ReadSite[] = []
  for (const use of uses) {
    if ((use.role === 'page' && !pages) || !use.own || use.member === null || !(members[use.module]?.includes(use.member) ?? false)) continue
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

/** What the const `name` of the file around `from` is given, undefined where there is none. */
function constant (from: ts.Node, name: string): ts.Expression | undefined {
  for (let at = from as ts.Node | undefined; at !== undefined; at = at.parent) {
    if (!ts.isBlock(at) && !ts.isSourceFile(at)) continue
    for (const statement of at.statements) {
      if (!ts.isVariableStatement(statement) || (statement.declarationList.flags & ts.NodeFlags.Const) === 0) continue
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.name.text === name) return declaration.initializer
      }
    }
  }
  return undefined
}

/** Whether `name` is what the file of `from` takes from `electron-is-dev`, which is false in an installed app. */
const isDevPackage = (from: ts.Node, name: string): boolean => from.getSourceFile().statements.some((statement) =>
  ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === 'electron-is-dev' && statement.importClause?.name?.text === name) ||
  /^require\(['"]electron-is-dev['"]\)$/.test(constant(from, name)?.getText() ?? '')

/**
 * Whether `condition` holds in the installed app, which is packaged and bundled with `process.env.NODE_ENV` "production":
 * `isPackaged`, `electron-is-dev`, `is.dev`, a comparison of `NODE_ENV` with a string, a const of those, and their `!`, `&&`
 * and `||`; undefined for any other.
 */
export function inProduction (condition: ts.Expression, depth = 0): boolean | undefined {
  if (depth > 6) return undefined
  const of = (node: ts.Expression): boolean | undefined => inProduction(node, depth + 1)
  let at = condition
  while (ts.isParenthesizedExpression(at)) at = at.expression
  if (ts.isPrefixUnaryExpression(at) && at.operator === ts.SyntaxKind.ExclamationToken) {
    const holds = of(at.operand)
    return holds === undefined ? undefined : !holds
  }
  if (ts.isPropertyAccessExpression(at)) {
    if (at.name.text === 'isPackaged') return true
    return at.name.text === 'dev' && ts.isIdentifier(at.expression) && at.expression.text === 'is' ? false : undefined
  }
  if (ts.isIdentifier(at)) {
    if (isDevPackage(at, at.text)) return false
    const given = constant(at, at.text)
    return given === undefined ? undefined : of(given)
  }
  if (!ts.isBinaryExpression(at)) return undefined
  const kind = at.operatorToken.kind
  if (kind === ts.SyntaxKind.AmpersandAmpersandToken || kind === ts.SyntaxKind.BarBarToken) {
    const decides = kind === ts.SyntaxKind.BarBarToken
    const [left, right] = [of(at.left), of(at.right)]
    if (left === decides || right === decides) return decides
    return left === undefined || right === undefined ? undefined : !decides
  }
  const equal = kind === ts.SyntaxKind.EqualsEqualsEqualsToken || kind === ts.SyntaxKind.EqualsEqualsToken
  if (!equal && kind !== ts.SyntaxKind.ExclamationEqualsEqualsToken && kind !== ts.SyntaxKind.ExclamationEqualsToken) return undefined
  const other = isNodeEnv(at.left) ? at.right : isNodeEnv(at.right) ? at.left : undefined
  if (other === undefined || !(ts.isStringLiteral(other) || ts.isNoSubstitutionTemplateLiteral(other))) return undefined
  return (other.text === PRODUCTION) === equal
}

const leaves = (statement: ts.Statement): boolean =>
  ts.isReturnStatement(statement) || ts.isThrowStatement(statement) || (ts.isBlock(statement) && statement.statements.some((one) => ts.isReturnStatement(one) || ts.isThrowStatement(one)))

/** Whether `node` is reached only in an app that is not packaged, so never in the installed app. */
export function devOnly (node: ts.Node): boolean {
  for (let at = node; at.parent !== undefined; at = at.parent) {
    const parent = at.parent
    if (ts.isIfStatement(parent) && at !== parent.expression) {
      if (inProduction(parent.expression) === (at === parent.elseStatement)) return true
    } else if (ts.isConditionalExpression(parent) && at !== parent.condition) {
      if (inProduction(parent.condition) === (at === parent.whenFalse)) return true
    } else if (ts.isBinaryExpression(parent) && at === parent.right) {
      const kind = parent.operatorToken.kind
      if (kind === ts.SyntaxKind.AmpersandAmpersandToken && inProduction(parent.left) === false) return true
      if (kind === ts.SyntaxKind.BarBarToken && inProduction(parent.left) === true) return true
    } else if (ts.isBlock(parent) || ts.isSourceFile(parent)) {
      for (const before of parent.statements) {
        if (before === at) break
        if (ts.isIfStatement(before) && before.elseStatement === undefined && leaves(before.thenStatement) && inProduction(before.expression) === true) return true
      }
    }
  }
  return false
}

/** What `value`, a path a site's argument stands for, is from the project's folder: undefined for one outside it, in a package, or no path at all. */
export function projectPathOf (dir: string, value: string, paths: PlatformPath = platform): string | undefined {
  const written = value.split(paths.sep).join('/')
  const path = written.startsWith(`${RESOURCES}/app/`) ? written.slice(`${RESOURCES}/app/`.length) : paths.relative(dir, value).split(paths.sep).join('/')
  return path === '' || path === '..' || path.startsWith('../') || paths.isAbsolute(path) || path.split('/').includes('node_modules') ? undefined : path
}

/** `projectPathOf` for a value a read is given, which stands for a file of the project only as a full path of this system. */
export const withinProject = (dir: string, value: string, paths: PlatformPath = platform): string | undefined =>
  (paths.isAbsolute(value) ? projectPathOf(dir, value, paths) : undefined)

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

/** What a crawl of the parts of the Electron app `electron` of `project` found, in the project's own files: the uses and the trees they were read from. */
export function crawlApp (project: Project, electron: ElectronSettings): { uses: Use[], trees: Map<string, ts.SourceFile> } {
  const roles: [string | undefined, Use['role']][] = [[electron.main, 'main'], [electron.preload, 'preload'], ...(electron.processes ?? []).map((path): [string, Use['role']] => [path, 'process'])]
  const entries: Entry[] = roles.flatMap(([path, role]) => (path !== undefined && isFile(join(project.dir, path)) ? [{ file: join(project.dir, path), role, package: null }] : []))
  const trees = new Map<string, ts.SourceFile>()
  const { uses } = crawl(entries, { dir: project.dir, resolver: projectResolver(project.dir), packages: false, trees })
  return { uses, trees }
}
