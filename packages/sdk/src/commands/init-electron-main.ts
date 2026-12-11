// What an Electron app's main process and preload show of themselves, read with detection's crawl and parser: main and
// every file of the project it imports, for its ipcMain handlers, the pages its windows load, the preload each window names
// (each as the paths the code writes out) and the schemes it serves itself (`protocol.handle`, `protocol.register*Protocol`),
// with the page each handler names; and the preload with its imports, for the names it gives the page's window.
// Both give the calls that read a file by its path (`electron/file-reads.ts`). The crawl keeps to the app's own files, so no
// package they import is read, and each file is read and parsed once.
import { basename, isAbsolute, relative, sep } from 'node:path'
import ts from 'typescript'
import { crawl } from '../detect/crawl.ts'
import { folded, keyOf } from '../detect/fold.ts'
import { projectResolver } from '../detect/resolve.ts'
import { scopesOf } from '../detect/scope.ts'
import type { Use } from '../detect/types.ts'
import { readSites } from '../electron/file-reads.ts'
import type { ReadSite } from '../electron/file-reads.ts'
import { inProject } from './init-electron-configs.ts'
import { pathsOf } from './init-electron-paths.ts'
import type { PathContext } from './init-electron-paths.ts'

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
  served: { scheme: string, page?: string }[]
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
function pageOfHandler (handler: ts.Node, ctx: PathContext): string | undefined {
  const pages: string[] = []
  const folders: string[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isTemplateExpression(node) || ts.isCallExpression(node) || (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken)) {
      const values = pathsOf(node, ctx).filter((value) => isAbsolute(value))
      const found = values.length === 1 && values[0] !== undefined ? inProject(ctx.root, values[0]) : undefined
      if (found !== undefined) {
        if (/\.html?$/i.test(found)) pages.push(found)
        else if (!basename(found).includes('.')) folders.push(found)
        return
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(handler)
  return pages[0] ?? (folders[0] === undefined ? undefined : `${folders[0]}/index.html`)
}

/**
 * What main, at `main` (absolute), and the project's files it imports show: `dirnameOf` is the folder `__dirname` stands for
 * in a file of them when the app runs, which is the built file's folder when a bundler or tsc writes main elsewhere.
 */
export function readMain (root: string, main: string, dirnameOf: (file: string) => string): MainRead {
  const { trees, uses, reads } = crawled(root, main, 'main')
  const loads: MainRead['loads'] = []
  const preloads: MainRead['preloads'] = []
  const served: MainRead['served'] = []
  for (const [file, tree] of trees) {
    const ctx = { dirname: dirnameOf(file), root, scopes: scopesOf() }
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && Object.hasOwn(LOADS, node.expression.name.text) && node.arguments[0] !== undefined) {
        loads.push({ kind: LOADS[node.expression.name.text] as 'file' | 'url', values: pathsOf(node.arguments[0], ctx) })
      } else if (ts.isCallExpression(node) && servesScheme(node) && node.arguments[0] !== undefined) {
        const scheme = folded(node.arguments[0], { scopes: ctx.scopes })
        const handler = node.arguments[1]
        const page = handler === undefined ? undefined : pageOfHandler(handler, ctx)
        if (typeof scheme === 'string') served.push({ scheme: scheme.toLowerCase(), ...(page === undefined ? {} : { page }) })
      } else if (isPreloadSetting(node)) {
        const value = ts.isPropertyAssignment(node) ? node.initializer : node.name
        const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1
        preloads.push({ file: relative(root, file).split(sep).join('/'), line, values: pathsOf(value, ctx) })
      }
      ts.forEachChild(node, visit)
    }
    visit(tree)
  }
  return { handlers: uses.filter((use) => use.module === 'electron' && use.member !== null && HANDLERS.has(use.member)).length, loads, preloads, reads, served }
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
