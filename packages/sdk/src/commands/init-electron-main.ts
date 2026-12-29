// What an Electron app's main process and preload show of themselves, read with detection's crawl and parser: main and
// every file of the project it imports, for its ipcMain handlers, the pages its windows load, the preload each window names
// (each as the paths the code writes out) and the schemes it serves itself (`protocol.handle`, `protocol.register*Protocol`),
// with the page each handler names; and the preload with its imports, for the names it gives the page's window.
// Both give the calls that read a file by its path (`electron/file-reads.ts`). The crawl keeps to the app's own files, so no
// package they import is read, and each file is read and parsed once.
import { basename, isAbsolute, relative, resolve, sep } from 'node:path'
import ts from 'typescript'
import { crawl } from '../detect/crawl.ts'
import { keyOf } from '../detect/fold.ts'
import { projectResolver } from '../detect/resolve.ts'
import type { Use } from '../detect/types.ts'
import { readSites } from '../electron/file-reads.ts'
import type { ReadSite } from '../electron/file-reads.ts'
import { inProject } from './init-electron-configs.ts'
import { HOLE, Reader } from './init-electron-eval.ts'
import type { Module } from './init-electron-eval.ts'
import { programOf } from './init-electron-files.ts'
import { boundModule } from './init-electron-paths.ts'

export interface MainRead {
  /** How many handlers main and its files give ipcMain. */
  handlers: number
  /** Each page a window loads, in the order main and then the files it imports write them: `file` for loadFile, `url` for loadURL, with what its argument stands for. */
  loads: { kind: 'file' | 'url', values: string[] }[]
  /** Each `webPreferences.preload`, where it is written (project-relative) and the paths it stands for. */
  preloads: { file: string, line: number, values: string[] }[]
  /** Each call that reads a file by its path. */
  reads: ReadSite[]
  /** Each scheme main serves itself, lowercased, with the page of the project its handler names, where it names one. */
  served: { scheme: string, page?: string, folder?: string }[]
  /** Whether a window loads an address of the web. */
  remote: boolean
  /** Whether main or a file it imports uses `electron`. */
  electron: boolean
}

const HANDLERS = new Set(['ipcMain.handle', 'ipcMain.handleOnce', 'ipcMain.on', 'ipcMain.once', 'ipcMain.addListener'])
/** The methods of `protocol` that serve a scheme with a handler, the scheme first and the handler second. */
const SERVES = /^(?:handle|register(?:File|Buffer|String|Stream|Http)Protocol)$/
const LOADS: Readonly<Record<string, 'file' | 'url'>> = { loadFile: 'file', loadURL: 'url' }

/** The project's own files reached from `file`, the entry of `role`, each with the tree the crawl parsed it into (`file` first, the rest by path), and the uses they hold. */
function crawled (root: string, file: string, role: Use['role']): { trees: [string, ts.SourceFile][], uses: Use[], reads: ReadSite[] } {
  const trees = new Map<string, ts.SourceFile>()
  const { uses } = crawl([{ file, role, package: null }], { dir: root, resolver: projectResolver(root), packages: false, trees })
  const shown = (one: string): string => relative(root, one).split(sep).join('/')
  const rest = [...trees].filter(([one]) => one !== file).sort(([a], [b]) => (shown(a) < shown(b) ? -1 : 1))
  const first = trees.get(file)
  return { trees: first === undefined ? rest : [[file, first], ...rest], uses, reads: readSites(root, trees, uses) }
}

/** Whether `property` is the `preload` of a `webPreferences` object. */
function isPreloadSetting (property: ts.Node): property is ts.PropertyAssignment | ts.ShorthandPropertyAssignment {
  if (!(ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property)) || keyOf(property.name) !== 'preload') return false
  const owner = property.parent.parent
  return ts.isPropertyAssignment(owner) && keyOf(owner.name) === 'webPreferences'
}

/** Whether `call` serves a scheme: a method of `SERVES` called on `protocol`, by that name or as a member of another object. */
function servesScheme (call: ts.CallExpression): boolean {
  const callee = call.expression
  if (!ts.isPropertyAccessExpression(callee) || !SERVES.test(callee.name.text)) return false
  const owner = callee.expression
  return (ts.isIdentifier(owner) && owner.text === 'protocol') || (ts.isPropertyAccessExpression(owner) && owner.name.text === 'protocol')
}

/**
 * The page of the project the handler `handler` names: the first HTML file a path in its code stands for, else the `index.html`
 * of the first folder one stands for. Only a path the code writes out from the app's folder counts, never one made of the request.
 */
function pageOfHandler (handler: ts.Node, mod: Module, reader: Reader, root: string): { page?: string, folder?: string } {
  const pages: string[] = []
  const folders: string[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isTemplateExpression(node) || ts.isCallExpression(node) || ts.isIdentifier(node) || (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken)) {
      const values = reader.texts(node, mod).map((value) => value.replace(/^file:\/\//, '')).filter((value) => isAbsolute(value))
      for (const value of values) {
        const hole = value.indexOf(HOLE)
        const found = inProject(root, hole === -1 ? value : value.slice(0, hole).replace(/[^/\\]*$/, ''))
        if (found === undefined) continue
        if (hole === -1 && /\.html?$/i.test(found)) pages.push(found)
        else if (!basename(found).includes('.')) folders.push(found)
      }
      if (values.length > 0) return
    }
    ts.forEachChild(node, visit)
  }
  visit(handler)
  // The folder main runs in, joined with the request, is where every file of the app is: it says of no page.
  const named = folders.find((folder) => resolve(root, folder) !== mod.dirname)
  const page = pages[0] ?? (named === undefined ? undefined : `${named}/index.html`)
  return { ...(page === undefined ? {} : { page }), ...(folders[0] === undefined ? {} : { folder: folders[0] }) }
}

/** The package whose function serves the folder it is told over a scheme, `app` unless it names another. */
const SERVE_PACKAGE = 'electron-serve'

/**
 * What main, at `main` (absolute), and the project's files it imports show: `dirnameOf` is the folder `__dirname` stands for
 * in a file of them when the app runs, which is the built file's folder when a bundler or tsc writes main elsewhere; `globals`
 * holds what the names a build tool puts in main stand for, and `appPath` is what `app.getAppPath()` answers.
 */
export function readMain (root: string, main: string, dirnameOf: (file: string) => string, globals: ReadonlyMap<string, string> = new Map(), appPath = root): MainRead {
  const { trees, uses, reads } = crawled(root, main, 'main')
  const program = { ...programOf(root, globals, dirnameOf, new Map(trees)), appPath }
  const reader = new Reader(program)
  const loads: MainRead['loads'] = []
  const preloads: MainRead['preloads'] = []
  const served: MainRead['served'] = []
  for (const [file] of trees) {
    const mod = program.open(file)
    if (mod === undefined) continue
    const { tree } = mod
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && Object.hasOwn(LOADS, node.expression.name.text) && node.arguments[0] !== undefined) {
        loads.push({ kind: LOADS[node.expression.name.text] as 'file' | 'url', values: reader.texts(node.arguments[0], mod) })
      } else if (ts.isCallExpression(node) && servesScheme(node) && node.arguments[0] !== undefined) {
        const handler = node.arguments[1]
        const names = handler === undefined ? {} : pageOfHandler(handler, mod, reader, root)
        for (const scheme of reader.texts(node.arguments[0], mod)) if (!scheme.includes(HOLE)) served.push({ scheme: scheme.toLowerCase(), ...names })
      } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && boundModule(node.expression, mod.scopes)?.specifier === SERVE_PACKAGE && node.arguments[0] !== undefined) {
        const options = reader.objects(node.arguments[0], mod)
        const folder = options.flatMap((one) => reader.textsAt(one.object, one.mod, 'directory')).flatMap((path) => inProject(root, path) ?? []).at(0)
        const scheme = options.flatMap((one) => reader.textsAt(one.object, one.mod, 'scheme')).at(0) ?? 'app'
        if (folder !== undefined) served.push({ scheme, page: `${folder}/index.html`, folder })
      } else if (isPreloadSetting(node)) {
        const value = ts.isPropertyAssignment(node) ? node.initializer : node.name
        const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1
        preloads.push({ file: relative(root, file).split(sep).join('/'), line, values: reader.texts(value, mod).filter((text) => !text.includes(HOLE)) })
      }
      ts.forEachChild(node, visit)
    }
    visit(tree)
  }
  const remote = loads.some((load) => load.values.some((value) => /^https:\/\/(?!localhost|127\.)/i.test(value)))
  return { handlers: uses.filter((use) => use.module === 'electron' && use.member !== null && HANDLERS.has(use.member)).length, loads, preloads, reads, served, remote, electron: uses.some((use) => use.module === 'electron') }
}

/**
 * The names the preload at `preload` (absolute), and the project's files it imports, give the page's window through
 * `contextBridge.exposeInMainWorld`, and the calls among them that read a file by its path.
 */
export function exposedBy (root: string, preload: string): { names: string[], reads: ReadSite[] } {
  const { uses, reads } = crawled(root, preload, 'preload')
  const names = uses.filter((use) => use.module === 'electron' && use.member === 'contextBridge.exposeInMainWorld').map((use) => use.args[0])
  return { names: [...new Set(names.filter((name): name is string => typeof name === 'string'))], reads }
}
