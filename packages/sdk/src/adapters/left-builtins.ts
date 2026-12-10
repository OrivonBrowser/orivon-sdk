// What `build` reads in the page scripts a project's own command wrote: a Node built-in still in one, as a static import (the
// script does not load), as a call that loads it (the script throws where the call runs), or as a stand-in its bundler put in the
// built-in's place. Each means the config of the bundler that wrote it lacks the SDK's plugin, and `build` says so once, naming
// the line to add. An Electron app is not read: the boot gives its pages Node's own `require`.
import { readFileSync } from 'node:fs'
import { builtinModules, isBuiltin } from 'node:module'
import ts from 'typescript'
import type { BundleFile } from '../bundle/walk.ts'
import { parseSource } from '../detect/source.ts'
import { isFields, problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Project } from '../project.ts'
import * as words from '../words.ts'
import type { PageBundler } from '../words.ts'

const SCRIPT = /\.m?js$/i
const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
const SPECIFIER = `(?:node:[\\w/.-]+|${builtinModules.filter((name) => !name.startsWith('node:')).map(escaped).join('|')})`
/** Text that may hold one: what the parser then reads, so a script that names none is never parsed. */
const MAYBE = new RegExp(`(?:\\b(?:__)?require|\\bimport)\\s*\\(\\s*["'\`]${SPECIFIER}["'\`]|\\b(?:from|import)\\s*["']${SPECIFIER}["']|\\(ignored\\)|__vite-browser-external`)
/** webpack's comment over a module it left empty, unminified: `!*** fs (ignored) ***!`. */
const WEBPACK_STAND_IN = /!\*{3} ((?:node:)?[\w/.-]+) \(ignored\) \*{3}!/
const VITE_STAND_IN = '__vite-browser-external'
/** The bundlers a project's packages name, in the order one is taken for the bundler that wrote its scripts: Next brings webpack. */
const BY_PACKAGE: readonly PageBundler[] = ['vite', 'webpack', 'esbuild']

interface Left {
  name: string | undefined
  /** `import`: a static import or export; `call`: a call that loads it; `stand-in`: a bundler's module in its place. */
  how: 'import' | 'call' | 'stand-in'
  /** The bundler the script itself names. */
  bundler?: PageBundler
}

const isBuiltinName = (name: string): boolean => name.startsWith('node:') || isBuiltin(name)

/** What the code of a script loads of a built-in: its first static import of one, else its first call that loads one. */
function loadsIn (text: string, file: string): Left | undefined {
  let call: Left | undefined
  let imported: Left | undefined
  const visit = (node: ts.Node): void => {
    if (imported !== undefined) return
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier !== undefined && ts.isStringLiteral(node.moduleSpecifier) && isBuiltinName(node.moduleSpecifier.text)) {
      imported = { name: node.moduleSpecifier.text, how: 'import' }
      return
    }
    if (call === undefined && ts.isCallExpression(node)) {
      const callee = node.expression
      const loads = callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && (callee.text === 'require' || callee.text === '__require'))
      const first = node.arguments[0]
      if (loads && first !== undefined && ts.isStringLiteralLike(first) && isBuiltinName(first.text)) call = { name: first.text, how: 'call' }
    }
    ts.forEachChild(node, visit)
  }
  visit(parseSource(text, file))
  return imported ?? call
}

/** What a script holds of a built-in: what its code loads, else a bundler's stand-in. */
function leftIn (text: string, file: string): Left | undefined {
  if (!MAYBE.test(text)) return undefined
  const loaded = loadsIn(text, file)
  if (loaded !== undefined) return text.includes('__webpack_require__') ? { ...loaded, bundler: 'webpack' } : loaded
  const webpack = WEBPACK_STAND_IN.exec(text)?.[1]
  if (webpack !== undefined && isBuiltinName(webpack)) return { name: webpack, how: 'stand-in', bundler: 'webpack' }
  return text.includes(VITE_STAND_IN) ? { name: undefined, how: 'stand-in', bundler: 'vite' } : undefined
}

/** The bundler that wrote a script: Next where the project builds with it, else the one the script names, else the one the project installs. */
function bundlerOf (project: Project, left: Left): PageBundler | undefined {
  const json = project.packageJson ?? {}
  const named = new Set([json['dependencies'], json['devDependencies']].flatMap((deps) => (isFields(deps) ? Object.keys(deps) : [])))
  if (named.has('next')) return 'next'
  return left.bundler ?? BY_PACKAGE.find((name) => named.has(name))
}

/**
 * The one finding for the scripts among `files` (the output folder `output` as `build` names it) that hold a built-in: a problem
 * for the first that imports one, else a warning for the first that loads one with a call or holds a stand-in; none for an
 * Electron app.
 */
export function pluginFinding (project: Project, output: string, files: readonly BundleFile[]): Finding | undefined {
  if (project.settings.electron !== undefined) return undefined
  let first: { file: string, left: Left } | undefined
  for (const file of files) {
    if (!SCRIPT.test(file.relative)) continue
    const left = leftIn(readFileSync(file.absolute, 'utf8'), file.relative)
    if (left === undefined) continue
    if (left.how === 'import') {
      first = { file: file.relative, left }
      break
    }
    first ??= { file: file.relative, left }
  }
  if (first === undefined) return undefined
  const { left } = first
  const at = `${output}/${first.file}`
  const bundler = bundlerOf(project, left)
  if (left.how === 'import') return problem(at, words.buildBuiltinImported(left.name ?? '', bundler))
  return warning(at, left.how === 'call' ? words.buildBuiltinCalled(left.name ?? '', bundler) : words.buildBuiltinStandIn(left.name, bundler))
}
