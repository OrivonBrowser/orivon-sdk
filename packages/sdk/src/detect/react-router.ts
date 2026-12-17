// The modules of a React Router project that run in the page: `root` and `entry.client` of its app folder (`app/`, or the
// `appDirectory` react-router.config sets), and each route module its routes file names. The routes file is parsed, never run: its
// default export is read as the helpers `route`, `index`, `layout` and `prefix` of `@react-router/dev/routes` and the
// `flatRoutes` of `@react-router/fs-routes` write it, through an array, a name the file declares and the usual wrappers
// (`satisfies`, `as`, `!`, `await`, parentheses). A file name that is not a string written out, a call of another function, or an
// option of `flatRoutes` other than `rootDirectory` is something detection would have to run the file to know: the project is then
// left unread, with a warning that names the line. A route module is read as the client build has it: React Router takes out its
// `loader`, `action`, `middleware` and `headers`, and what only they used. `entry.server`, the routes file, the config and a
// `.server` module are never in the page.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import type ts from 'typescript'
import type { Project } from '../project.ts'
import * as words from '../words.ts'
import { configString, configTree, typescript } from './config-string.ts'
import { moduleWithout } from './route-exports.ts'
import type { ModuleText } from './route-exports.ts'

/** The extensions React Router tries for an entry file, in its order. */
const EXTENSIONS = ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.mts']
const CONFIGS = EXTENSIONS.map((extension) => `react-router.config${extension}`)
const MODULE = /\.(?:[cm]?[jt]s|[jt]sx)$/i
/** The exports of a route module that only the server calls; React Router takes them out of the client build. */
const SERVER_EXPORTS = ['loader', 'action', 'middleware', 'unstable_middleware', 'headers']
/** The folder of its route modules `flatRoutes` reads when it is given none. */
const FLAT_FOLDER = 'routes'
const DEPTH = 16

/** What the routes file says: the route modules it names, or the first place it holds something that is not read. */
type Routes = { files: string[] } | { at: ts.Node, tree: ts.SourceFile }

/** What the reading gives: the modules of the page, or why the project is left unread. */
export type ReactRouterSources = { modules: ModuleText[] } | { unread: { text: string, file: string, line: number } }

/** The first of `stem` with an extension React Router takes that is a file of `dir`. */
const entryIn = (dir: string, stem: string): string | undefined => EXTENSIONS.map((extension) => join(dir, `${stem}${extension}`)).find((file) => existsSync(file))

const isFolder = (path: string): boolean => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/** The route modules `flatRoutes` finds in `folder`: each file of it, and the `route` (else `index`) file of each folder of it; hidden ones are left out. */
function flatModules (folder: string): string[] {
  if (!isFolder(folder)) return []
  return readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((entry) => {
    const path = join(folder, entry.name)
    if (entry.name.startsWith('.')) return []
    if (entry.isFile()) return MODULE.test(entry.name) ? [path] : []
    const inside = entry.isDirectory() ? entryIn(path, 'route') ?? entryIn(path, 'index') : undefined
    return inside === undefined ? [] : [inside]
  })
}

/** The route modules of the routes file `file`, under the app folder `app`. */
function routesOf (app: string, file: string): Routes {
  const t = typescript()
  const tree = configTree(file, readFileSync(file, 'utf8'))
  const declared = new Map<string, ts.Expression>()
  let exported: ts.Expression | undefined
  for (const statement of tree.statements) {
    if (t.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) if (t.isIdentifier(declaration.name) && declaration.initializer !== undefined) declared.set(declaration.name.text, declaration.initializer)
    if (t.isExportAssignment(statement) && statement.isExportEquals !== true) exported = statement.expression
  }
  const files: string[] = []
  let unread: ts.Node | undefined
  const refuse = (node: ts.Node): void => { unread ??= node }
  const inner = (node: ts.Expression): ts.Expression => {
    let found = node
    while (t.isParenthesizedExpression(found) || t.isAsExpression(found) || t.isSatisfiesExpression(found) || t.isNonNullExpression(found) || t.isAwaitExpression(found)) found = found.expression
    return found
  }
  const written = (node: ts.Expression | undefined): string | undefined => {
    const value = node === undefined ? undefined : inner(node)
    return value !== undefined && t.isStringLiteralLike(value) ? value.text : undefined
  }
  const add = (name: string | undefined, node: ts.Node): void => {
    if (name === undefined) refuse(node)
    else if (existsSync(resolve(app, name))) files.push(resolve(app, name))
  }
  const walk = (node: ts.Expression, depth: number): void => {
    const value = inner(node)
    if (depth > DEPTH) return refuse(value)
    if (t.isArrayLiteralExpression(value)) {
      for (const element of value.elements) walk(t.isSpreadElement(element) ? element.expression : element, depth + 1)
    } else if (t.isIdentifier(value) && declared.has(value.text)) {
      walk(declared.get(value.text) as ts.Expression, depth + 1)
    } else if (t.isCallExpression(value) && t.isIdentifier(value.expression)) {
      const args = value.arguments
      const children = (from: number): void => { for (const argument of args.slice(from)) if (t.isArrayLiteralExpression(inner(argument))) walk(argument, depth + 1) }
      switch (value.expression.text) {
        case 'route':
          add(written(args[1]), value)
          children(2)
          break
        case 'index':
          add(written(args[0]), value)
          break
        case 'layout':
          add(written(args[0]), value)
          children(1)
          break
        case 'prefix':
          if (args[1] === undefined) refuse(value)
          else walk(args[1], depth + 1)
          break
        case 'flatRoutes': {
          const option = args[0] === undefined ? undefined : inner(args[0])
          const only = option !== undefined && t.isObjectLiteralExpression(option) && option.properties.length === 1 ? option.properties[0] : undefined
          const folder = only !== undefined && t.isPropertyAssignment(only) && only.name.getText(tree) === 'rootDirectory' ? written(only.initializer) : undefined
          if (args.length === 0 || folder !== undefined) files.push(...flatModules(resolve(app, folder ?? FLAT_FOLDER)))
          else refuse(value)
          break
        }
        default:
          refuse(value)
      }
    } else refuse(value)
  }
  if (exported !== undefined) walk(exported, 0)
  return unread === undefined ? { files } : { at: unread, tree }
}

/** The modules of the React Router project that run in the page, or the warning that its routes file is not read. */
export function reactRouterSources (project: Project): ReactRouterSources {
  const app = resolve(project.dir, configString(project.dir, CONFIGS, 'appDirectory') ?? 'app')
  const routes = entryIn(app, 'routes')
  const named = routes === undefined ? { files: [] } : routesOf(app, routes)
  if (routes !== undefined && 'at' in named) {
    const file = relative(project.dir, routes).split(sep).join('/')
    return { unread: { text: words.detectionRoutesUnread(file), file, line: named.tree.getLineAndCharacterOfPosition(named.at.getStart(named.tree)).line + 1 } }
  }
  const root = entryIn(app, 'root')
  const entry = entryIn(app, 'entry.client')
  const modules = [...new Set([...(root === undefined ? [] : [root]), ...('files' in named ? named.files : [])])].map((file) => moduleWithout(file, SERVER_EXPORTS))
  return { modules: [...modules, ...(entry === undefined ? [] : [{ file: entry }])] }
}
