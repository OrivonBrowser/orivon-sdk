// The bundler configs of an Electron app, read for where its build writes what: webpack's (the file each entry becomes, the
// pages HtmlWebpackPlugin writes, the port of its dev server), Vite's (the index.html it builds, the port of its dev server)
// and tsconfig.json's (the folder tsc writes each source into). A config is a file a script names with --config, or one at
// its tool's usual name in the project's folder or a folder of it. Its exported object is read as written, with its paths
// resolved as the tool resolves them; a value the code computes some other way is not seen, and a default stands in for it.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import ts from 'typescript'
import { folded, inner, keyOf } from '../detect/fold.ts'
import { scopesOf } from '../detect/scope.ts'
import type { Scopes } from '../detect/scope.ts'
import type { Literal } from '../detect/types.ts'
import { parseSource } from '../detect/source.ts'
import { boundModule, pathsOf } from './init-electron-paths.ts'
import type { PathContext } from './init-electron-paths.ts'

export type Tool = 'webpack' | 'vite' | 'tsc'

export interface Config {
  tool: Tool
  /** Project-relative, posix. */
  file: string
  /** Each file an entry becomes, and its source, both project-relative; `preload` when the entry or its config is made for a preload. */
  entries: { built: string, source: string, preload: boolean }[]
  /** The pages it writes, project-relative. */
  pages: string[]
  /** Where its dev server listens. */
  server?: { host: string, port: number }
  /** tsc's: the source a built file is written from, and the folder a source is written into, both project-relative. */
  sourceOf?: (built: string) => string | undefined
  builtDirOf?: (source: string) => string | undefined
}

/** The name each tool reads its config from when no --config names one. */
export const USUAL_CONFIG: Readonly<Record<Tool, RegExp>> = {
  webpack: /^webpack\.config\.[cm]?[jt]s$/,
  vite: /^vite\.config\.[cm]?[jt]s$/,
  tsc: /^tsconfig\.json$/
}
/** A webpack config by its name, in the project's folder or a folder of it: `webpack.main.config.js` as well as `webpack.config.js`. */
const WEBPACK_NAME = /(?:^|\.)webpack(?:\.[\w-]+)*\.config\.[cm]?[jt]s$/
const DEFAULT_PORT: Readonly<Record<Tool, number>> = { webpack: 8080, vite: 5173, tsc: 0 }
const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']
const MAX_DEPTH = 8

/** `path` as written from the project's folder, posix; undefined for a path outside it. */
export function inProject (root: string, path: string): string | undefined {
  const from = relative(root, resolve(root, path))
  return from === '' || from.startsWith('..') || isAbsolute(from) ? undefined : from.split(sep).join('/')
}

export const isFile = (path: string): boolean => existsSync(path) && statSync(path).isFile()

/** The objects a function's body returns. */
function returnedBy (body: ts.ConciseBody, scopes: Scopes, depth: number): ts.ObjectLiteralExpression[] {
  if (!ts.isBlock(body)) return objectsOf(body, scopes, depth + 1)
  const returned: ts.Expression[] = []
  const visit = (child: ts.Node): void => {
    if (ts.isReturnStatement(child) && child.expression !== undefined) returned.push(child.expression)
    else if (!ts.isFunctionLike(child)) ts.forEachChild(child, visit)
  }
  ts.forEachChild(body, visit)
  return returned.flatMap((value) => objectsOf(value, scopes, depth + 1))
}

/** The object literals a value stands for: itself, a constant's, an array's elements, the objects a call such as `defineConfig` or `merge` is given, and what a function returns. */
function objectsOf (node: ts.Expression, scopes: Scopes, depth = 0): ts.ObjectLiteralExpression[] {
  if (depth > MAX_DEPTH) return []
  const at = inner(node, true)
  if (ts.isObjectLiteralExpression(at)) return [at]
  if (ts.isArrayLiteralExpression(at)) return at.elements.flatMap((element) => (ts.isSpreadElement(element) ? [] : objectsOf(element, scopes, depth + 1)))
  if (ts.isCallExpression(at)) return at.arguments.flatMap((arg) => objectsOf(arg, scopes, depth + 1))
  if (ts.isArrowFunction(at) || ts.isFunctionExpression(at)) return returnedBy(at.body, scopes, depth)
  if (!ts.isIdentifier(at)) return []
  const declaration = scopes.declarationOf(at)
  if (declaration !== undefined && ts.isVariableDeclaration(declaration) && declaration.initializer !== undefined) return objectsOf(declaration.initializer, scopes, depth + 1)
  return declaration !== undefined && ts.isFunctionDeclaration(declaration) && declaration.body !== undefined ? returnedBy(declaration.body, scopes, depth) : []
}

/** The objects a config module exports: `module.exports = ...`, `export default ...` or `export = ...`. */
function exportedObjects (tree: ts.SourceFile, scopes: Scopes): ts.ObjectLiteralExpression[] {
  return tree.statements.flatMap((statement) => {
    if (ts.isExportAssignment(statement)) return objectsOf(statement.expression, scopes)
    if (!ts.isExpressionStatement(statement) || !ts.isBinaryExpression(statement.expression) || statement.expression.operatorToken.kind !== ts.SyntaxKind.EqualsToken) return []
    const left = statement.expression.left
    const exported = ts.isPropertyAccessExpression(left) && left.name.text === 'exports' && ts.isIdentifier(left.expression) && left.expression.text === 'module'
    return exported ? objectsOf(statement.expression.right, scopes) : []
  })
}

/** The value of the property `key` of `object`, as written. */
function property (object: ts.ObjectLiteralExpression | undefined, key: string): ts.Expression | undefined {
  for (const member of object?.properties ?? []) {
    if (ts.isPropertyAssignment(member) && keyOf(member.name) === key) return member.initializer
    if (ts.isShorthandPropertyAssignment(member) && member.name.text === key) return member.name
  }
  return undefined
}

const objectAt = (object: ts.ObjectLiteralExpression | undefined, key: string, scopes: Scopes): ts.ObjectLiteralExpression | undefined => {
  const value = property(object, key)
  return value === undefined ? undefined : objectsOf(value, scopes)[0]
}

/** The first path a property stands for, or undefined. */
const pathAt = (object: ts.ObjectLiteralExpression | undefined, key: string, ctx: PathContext): string | undefined => {
  const value = property(object, key)
  return value === undefined ? undefined : pathsOf(value, ctx)[0]
}

/** The literal the property `key` of `object` is written as. */
function literalAt (object: ts.ObjectLiteralExpression | undefined, key: string, scopes: Scopes): Literal | undefined {
  const value = property(object, key)
  return value === undefined ? undefined : folded(value, { scopes })
}

/** The dev server a config's `devServer` or `server` object describes, over the tool's defaults. */
function serverOf (object: ts.ObjectLiteralExpression | undefined, tool: Tool, scopes: Scopes): { host: string, port: number } {
  const port = literalAt(object, 'port', scopes)
  const host = literalAt(object, 'host', scopes)
  const number = typeof port === 'number' ? port : typeof port === 'string' && /^\d+$/.test(port) ? Number(port) : DEFAULT_PORT[tool]
  return { host: typeof host === 'string' && host !== '' && host !== '0.0.0.0' ? host : 'localhost', port: number }
}

/** The file an entry's value becomes: a path, the last of a list (the one webpack exports), or the `import` of a descriptor. */
function entrySource (node: ts.Expression, scopes: Scopes): ts.Expression | undefined {
  const at = inner(node, false)
  if (ts.isArrayLiteralExpression(at)) {
    const last = at.elements.at(-1)
    return last === undefined || ts.isSpreadElement(last) ? undefined : last
  }
  if (!ts.isObjectLiteralExpression(at)) return at
  const imported = property(at, 'import')
  return imported === undefined ? undefined : entrySource(imported, scopes)
}

/** Each entry of webpack's `entry` with its name: a single one is `main`. */
function entriesOf (value: ts.Expression | undefined, scopes: Scopes): { name: string, source: ts.Expression }[] {
  if (value === undefined) return []
  const object = objectsOf(value, scopes)[0]
  if (object === undefined) {
    const one = entrySource(value, scopes)
    return one === undefined ? [] : [{ name: 'main', source: one }]
  }
  return object.properties.flatMap((member) => {
    const name = member.name === undefined ? undefined : keyOf(member.name)
    const source = ts.isPropertyAssignment(member) ? entrySource(member.initializer, scopes) : undefined
    return name === undefined || source === undefined ? [] : [{ name, source }]
  })
}

/** Whether `node` is `new HtmlWebpackPlugin(...)`, by the name the plugin is bound to or by its own name. */
function isHtmlPlugin (node: ts.Expression, scopes: Scopes): node is ts.NewExpression {
  if (!ts.isNewExpression(node) || !ts.isIdentifier(node.expression)) return false
  const bound = boundModule(node.expression, scopes)
  return bound === undefined ? /^Html(?:Webpack)?Plugin$/.test(node.expression.text) : bound.specifier === 'html-webpack-plugin'
}

function readWebpack (object: ts.ObjectLiteralExpression, file: string, root: string, scopes: Scopes): Pick<Config, 'entries' | 'pages' | 'server'> {
  const ctx: PathContext = { dirname: dirname(file), root, scopes }
  const name = literalAt(object, 'name', scopes)
  const target = literalAt(object, 'target', scopes)
  const context = resolve(root, pathAt(object, 'context', ctx) ?? '.')
  const output = objectAt(object, 'output', scopes)
  const outPath = resolve(root, pathAt(output, 'path', ctx) ?? 'dist')
  const filename = pathAt(output, 'filename', ctx) ?? '[name].js'
  const forPreload = /preload/i.test(basename(file)) || (typeof name === 'string' && /preload/i.test(name)) || (typeof target === 'string' && target.startsWith('electron-preload'))
  const entries = filename.replace('[name]', '').includes('[') ? [] : entriesOf(property(object, 'entry'), scopes).flatMap((entry) => {
    const source = pathsOf(entry.source, ctx)[0]
    const built = inProject(root, join(outPath, filename.replace('[name]', entry.name)))
    const from = source === undefined ? undefined : inProject(root, resolve(context, source))
    return built === undefined || from === undefined ? [] : [{ built, source: from, preload: forPreload || /preload/i.test(entry.name) }]
  })
  const plugins = property(object, 'plugins')
  const list = plugins === undefined ? undefined : inner(plugins, false)
  const pages = (list !== undefined && ts.isArrayLiteralExpression(list) ? list.elements : []).flatMap((plugin) => {
    const at = inner(plugin, false)
    if (!isHtmlPlugin(at, scopes)) return []
    const options = at.arguments?.[0] === undefined ? undefined : objectsOf(at.arguments[0], scopes)[0]
    const page = inProject(root, resolve(outPath, pathAt(options, 'filename', ctx) ?? 'index.html'))
    return page === undefined ? [] : [page]
  })
  const devServer = objectAt(object, 'devServer', scopes)
  return { entries, pages, ...(devServer === undefined ? {} : { server: serverOf(devServer, 'webpack', scopes) }) }
}

function readVite (object: ts.ObjectLiteralExpression | undefined, file: string, root: string, scopes: Scopes): Pick<Config, 'entries' | 'pages' | 'server'> {
  const ctx: PathContext = { dirname: dirname(file), root, scopes }
  const viteRoot = resolve(root, pathAt(object, 'root', ctx) ?? '.')
  const outDir = resolve(viteRoot, pathAt(objectAt(object, 'build', scopes), 'outDir', ctx) ?? 'dist')
  const page = isFile(join(viteRoot, 'index.html')) ? inProject(root, join(outDir, 'index.html')) : undefined
  return { entries: [], pages: page === undefined ? [] : [page], server: serverOf(objectAt(object, 'server', scopes), 'vite', scopes) }
}

function readTsconfig (file: string, root: string): Config | undefined {
  const read = ts.readConfigFile(file, (path) => ts.sys.readFile(path))
  if (read.error !== undefined) return undefined
  const options = ts.parseJsonConfigFileContent(read.config, ts.sys, dirname(file), undefined, file).options
  if (options.outDir === undefined || options.noEmit === true) return undefined
  const outDir = options.outDir
  const rootDir = options.rootDir ?? dirname(file)
  const within = (from: string, path: string): string | undefined => {
    const rel = relative(from, resolve(root, path))
    return rel.startsWith('..') || isAbsolute(rel) ? undefined : rel
  }
  return {
    tool: 'tsc',
    file: inProject(root, file) ?? basename(file),
    entries: [],
    pages: [],
    sourceOf: (built) => {
      const rel = /\.[cm]?js$/.test(built) ? within(outDir, built) : undefined
      const base = rel?.replace(/\.[cm]?js$/, '')
      const found = base === undefined ? undefined : SOURCE_EXTENSIONS.map((extension) => join(rootDir, base + extension)).find(isFile)
      return found === undefined ? undefined : inProject(root, found)
    },
    builtDirOf: (source) => {
      const rel = within(rootDir, source)
      return rel === undefined ? undefined : inProject(root, dirname(join(outDir, rel)))
    }
  }
}

/** The config of `tool` in `file`, read; undefined when it cannot be. */
function readConfig (tool: Tool, file: string, root: string): Config | undefined {
  if (tool === 'tsc') return readTsconfig(file, root)
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
  const tree = parseSource(text, file)
  const scopes = scopesOf()
  const objects = exportedObjects(tree, scopes)
  const shown = inProject(root, file) ?? basename(file)
  if (tool === 'vite') return { tool, file: shown, ...readVite(objects[0], file, root, scopes) }
  const read = objects.map((object) => readWebpack(object, file, root, scopes))
  const server = read.find((one) => one.server !== undefined)?.server
  return { tool, file: shown, entries: read.flatMap((one) => one.entries), pages: read.flatMap((one) => one.pages), ...(server === undefined ? {} : { server }) }
}

/**
 * The configs of the project in `root`: each one `named` (by scripts, project-relative) and each at a usual name among
 * `files` (the project's names, to one folder deep), read once, in that order.
 */
export function readConfigs (root: string, files: readonly string[], named: readonly { tool: Tool, file: string }[]): Config[] {
  const usual = files.flatMap((file): { tool: Tool, file: string }[] => {
    if (WEBPACK_NAME.test(basename(file))) return [{ tool: 'webpack', file }]
    if (!file.includes('/') && USUAL_CONFIG.vite.test(file)) return [{ tool: 'vite', file }]
    return !file.includes('/') && USUAL_CONFIG.tsc.test(file) ? [{ tool: 'tsc', file }] : []
  })
  const seen = new Set<string>()
  return [...named, ...usual].flatMap(({ tool, file }) => {
    const key = `${tool}\0${file}`
    if (seen.has(key) || !isFile(join(root, file))) return []
    seen.add(key)
    const config = readConfig(tool, join(root, file), root)
    return config === undefined ? [] : [config]
  })
}

/** The source the configs build into `built`, and the config that does, when one does. */
export function builtFrom (configs: readonly Config[], built: string): { source: string, config: Config } | undefined {
  for (const config of configs) {
    const source = config.entries.find((entry) => entry.built === built)?.source ?? config.sourceOf?.(built)
    if (source !== undefined) return { source, config }
  }
  return undefined
}
