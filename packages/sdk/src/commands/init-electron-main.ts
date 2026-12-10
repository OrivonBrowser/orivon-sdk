// What an Electron app's main process and preload show of themselves, read with detection's crawl and parser: main and
// every file of the project it imports, for its ipcMain handlers, the pages its windows load and the preload each window
// names (each as the paths the code writes out); and the preload with its imports, for the names it gives the page's window.
import { readFileSync } from 'node:fs'
import { relative, sep } from 'node:path'
import ts from 'typescript'
import { crawl } from '../detect/crawl.ts'
import { keyOf } from '../detect/fold.ts'
import { projectResolver } from '../detect/resolve.ts'
import { scopesOf } from '../detect/scope.ts'
import { parseSource } from '../detect/source.ts'
import type { Use } from '../detect/types.ts'
import { pathsOf } from './init-electron-paths.ts'

export interface MainRead {
  /** How many handlers main and its files give ipcMain. */
  handlers: number
  /** Each page a window loads, in the order main and then the files it imports write them: `file` for loadFile, `url` for loadURL, with what its argument stands for. */
  loads: { kind: 'file' | 'url', values: string[] }[]
  /** Each `webPreferences.preload`, where it is written (project-relative) and the paths it stands for. */
  preloads: { file: string, line: number, values: string[] }[]
}

const HANDLERS = new Set(['ipcMain.handle', 'ipcMain.handleOnce', 'ipcMain.on', 'ipcMain.once', 'ipcMain.addListener'])
const LOADS: Readonly<Record<string, 'file' | 'url'>> = { loadFile: 'file', loadURL: 'url' }

/** The files reached from `file`, the entry of `role`, and the uses they hold: own code only. */
function crawled (root: string, file: string, role: Use['role'], packages: ReadonlySet<string>): { files: string[], uses: Use[] } {
  const { files, uses } = crawl([{ file, role, package: null }], { dir: root, resolver: projectResolver(root), packages })
  return { files: [file, ...files.filter((one) => one !== file)], uses }
}

/** Whether `property` is the `preload` of a `webPreferences` object. */
function isPreloadSetting (property: ts.ObjectLiteralElementLike): property is ts.PropertyAssignment | ts.ShorthandPropertyAssignment {
  if (!(ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property)) || keyOf(property.name) !== 'preload') return false
  const owner = property.parent.parent
  return ts.isPropertyAssignment(owner) && keyOf(owner.name) === 'webPreferences'
}

/**
 * What main, at `main` (absolute), and the project's files it imports show: `dirnameOf` is the folder `__dirname` stands for
 * in a file of them when the app runs, which is the built file's folder when a bundler or tsc writes main elsewhere.
 */
export function readMain (root: string, main: string, dirnameOf: (file: string) => string, packages: ReadonlySet<string>): MainRead {
  const { files, uses } = crawled(root, main, 'main', packages)
  const loads: MainRead['loads'] = []
  const preloads: MainRead['preloads'] = []
  for (const file of files) {
    const tree = parseSource(readFileSync(file, 'utf8'), file)
    const ctx = { dirname: dirnameOf(file), root, scopes: scopesOf() }
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && Object.hasOwn(LOADS, node.expression.name.text) && node.arguments[0] !== undefined) {
        loads.push({ kind: LOADS[node.expression.name.text] as 'file' | 'url', values: pathsOf(node.arguments[0], ctx) })
      } else if (ts.isObjectLiteralElement(node) && ts.isObjectLiteralExpression(node.parent) && isPreloadSetting(node)) {
        const value = ts.isPropertyAssignment(node) ? node.initializer : node.name
        const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1
        preloads.push({ file: relative(root, file).split(sep).join('/'), line, values: pathsOf(value, ctx) })
      }
      ts.forEachChild(node, visit)
    }
    visit(tree)
  }
  return { handlers: uses.filter((use) => use.module === 'electron' && use.member !== null && HANDLERS.has(use.member)).length, loads, preloads }
}

/** The names the preload at `preload` (absolute), and the project's files it imports, give the page's window through `contextBridge.exposeInMainWorld`. */
export function exposedBy (root: string, preload: string, packages: ReadonlySet<string>): string[] {
  const names = crawled(root, preload, 'preload', packages).uses
    .filter((use) => use.module === 'electron' && use.member === 'contextBridge.exposeInMainWorld')
    .map((use) => use.args[0])
  return [...new Set(names.filter((name): name is string => typeof name === 'string'))]
}
