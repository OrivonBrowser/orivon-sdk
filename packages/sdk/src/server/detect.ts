// What `init` reads of a project that is a server with its own web pages: the one file `package.json`'s `start` runs, the
// port its pages are served on, the files its own code reads by a path, and whether that code loads a network client. The
// project's own code is the file and what it imports by a relative path: nothing of node_modules is read.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, posix } from 'node:path'
import ts from 'typescript'
import { parseSource } from '../detect/source.ts'
import { walk } from '../detect/walk.ts'
import { isFields } from '../findings.ts'
import type { Fields } from '../findings.ts'
import { SERVER_PORTS, isServerPath, tidyPath } from './settings.ts'

export interface StartLine {
  runner: 'bare' | 'node'
  run: string
  args: string[]
  env: Record<string, string>
}

const SHELL = /[&|;<>`$(){}\n]/
const SOURCE = /\.[cm]?[jt]sx?$/i
const CLIENT = /^(?:bare-)?(?:http1?|https|net|tls|tcp|fetch|ws)$/
const WEB = /^(?:bare-)?(?:http1?|https)$/
const MOST_FILES = 500

/** The words of a command, a quoted part kept whole. */
const wordsOf = (command: string): string[] => [...command.matchAll(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g)].map((match) => match[0].replace(/["']/g, ''))

/** `command` as one file run by `bare` or `node`, whatever path leads to the runtime; undefined for anything else. */
export function startLine (command: string): StartLine | undefined {
  if (SHELL.test(command)) return undefined
  const words = wordsOf(command)
  const env: Record<string, string> = {}
  for (;;) {
    const set = /^([A-Za-z_]\w*)=(.*)$/s.exec(words[0] ?? '')
    if (set === null) {
      if (words[0] !== 'cross-env' && words[0] !== 'npx') break
      words.shift()
      continue
    }
    env[set[1] as string] = set[2] as string
    words.shift()
  }
  const [program, file, ...args] = words
  const runner = program?.split(/[\\/]/).pop()?.replace(/\.(?:cmd|exe)$/, '')
  if ((runner !== 'bare' && runner !== 'node') || file === undefined || file.startsWith('-')) return undefined
  return isServerPath(file) ? { runner, run: tidyPath(file), args, env } : undefined
}

const isFile = (path: string): boolean => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** The file a relative import written in `from` leads to, from the project's folder. */
function resolved (root: string, from: string, specifier: string): string | undefined {
  const at = posix.join(posix.dirname(from), specifier)
  if (at.startsWith('..')) return undefined
  return [at, `${at}.js`, `${at}.mjs`, `${at}.cjs`, `${at}.ts`, `${at}/index.js`].find((path) => isFile(join(root, path)))
}

/** The written start of a string expression, and whether that is all of it. */
function literalStart (node: ts.Expression): { text: string, whole: boolean } | undefined {
  if (ts.isStringLiteralLike(node)) return { text: node.text, whole: true }
  if (ts.isTemplateExpression(node)) return { text: node.head.text, whole: false }
  return isSum(node) ? sumStart(node) : undefined
}

const isSum = (node: ts.Expression): node is ts.BinaryExpression => ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken

/** `literalStart` of a `+` of any length, its parts read in order with a list, not by recursion. */
function sumStart (sum: ts.BinaryExpression): { text: string, whole: boolean } | undefined {
  const waiting: ts.Expression[] = [sum]
  let text: string | undefined
  for (let node = waiting.pop(); node !== undefined; node = waiting.pop()) {
    if (isSum(node)) {
      waiting.push(node.right, node.left)
      continue
    }
    const start = literalStart(node)
    if (start === undefined) return text === undefined ? undefined : { text, whole: false }
    text = (text ?? '') + start.text
    if (!start.whole) return { text, whole: false }
  }
  return text === undefined ? undefined : { text, whole: true }
}

const isImportMetaUrl = (node: ts.Node): boolean => ts.isPropertyAccessExpression(node) && node.name.text === 'url' && ts.isMetaProperty(node.expression)

/** The path `join(...)` names by its written parts, from the file's folder (`__dirname`) or from the working folder, which is the project's. */
function joined (call: ts.CallExpression, file: string): string | undefined {
  const [first, ...rest] = call.arguments
  if (first === undefined) return undefined
  const fromFile = ts.isIdentifier(first) && first.text === '__dirname'
  const parts: string[] = []
  for (const argument of fromFile ? rest : call.arguments) {
    if (!ts.isStringLiteralLike(argument)) break
    parts.push(argument.text)
  }
  return parts.length === 0 || parts[0]?.startsWith('/') === true ? undefined : posix.join(fromFile ? posix.dirname(file) : '.', ...parts)
}

/** What a file of the project loads by a written name, and the files it starts or reads as its own by `require.resolve`. */
function loadsOf (source: ts.SourceFile): string[] {
  const found: string[] = []
  walk(source, (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier !== undefined && ts.isStringLiteral(node.moduleSpecifier)) found.push(node.moduleSpecifier.text)
    if (ts.isCallExpression(node)) {
      const [first] = node.arguments
      const loads = node.expression.kind === ts.SyntaxKind.ImportKeyword || /^(?:require(?:\.resolve|\.asset)?|import\.meta\.resolve)$/.test(node.expression.getText(source))
      if (loads && first !== undefined && ts.isStringLiteralLike(first)) found.push(first.text)
    }
  })
  return found
}

/** The package a specifier names, or undefined for a path or a scheme. */
const packageOf = (specifier: string): string | undefined =>
  /^(?:[./#]|[a-z][a-z0-9+.-]*:)/i.test(specifier) ? undefined : specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/')

/** The project's own code from the file `run`: each file with its text, in the order they are reached, and the packages and built-ins they load. */
export function ownCode (root: string, run: string): { files: Array<{ file: string, text: string }>, packages: Set<string> } {
  const files: Array<{ file: string, text: string }> = []
  const packages = new Set<string>()
  const seen = new Set<string>()
  const queue = [run.startsWith('.') ? tidyPath(run) : run]
  while (queue.length > 0 && seen.size < MOST_FILES) {
    const file = queue.shift() as string
    if (seen.has(file) || !isFile(join(root, file))) continue
    seen.add(file)
    const text = readFileSync(join(root, file), 'utf8')
    files.push({ file, text })
    for (const specifier of loadsOf(parseSource(text, file))) {
      const name = packageOf(specifier.replace(/^node:/, ''))
      if (name !== undefined) packages.add(name)
      if (!specifier.startsWith('./') && !specifier.startsWith('../')) continue
      const found = resolved(root, file, specifier)
      if (found !== undefined && SOURCE.test(found)) queue.push(found)
    }
  }
  return { files, packages }
}

export interface ServerCode {
  /** Files and folders its code reads by a written path, from the project's folder. */
  files: string[]
  /** Whether it loads `http`, `https`, `net`, `tls` or Bare's of them. */
  connects: boolean
  /** Whether it listens. */
  serves: boolean
  /** Whether it loads `http` or `https`, or Bare's of them. */
  web: boolean
}

/** The project's own code from `run`, read for the above. */
export function readServerCode (root: string, run: string): ServerCode {
  const named = new Set<string>()
  const { files: own, packages } = ownCode(root, run)
  for (const { file, text } of own) {
    walk(parseSource(text, file), (node) => {
      if (ts.isCallExpression(node)) {
        const callee = ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : ts.isIdentifier(node.expression) ? node.expression.text : ''
        if (callee === 'join' || callee === 'resolve') {
          const path = joined(node, file)
          if (path !== undefined) named.add(path)
        }
      }
      if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'URL') {
        const [path, base] = node.arguments ?? []
        const start = path === undefined || base === undefined || !isImportMetaUrl(base) ? undefined : literalStart(path)
        // Text cut short names the folder it ends in.
        if (start !== undefined) named.add(posix.join(posix.dirname(file), start.whole || start.text.endsWith('/') ? start.text : posix.dirname(start.text)))
      }
      // A list of written paths that a loop hands to `new URL` is read as each of them.
      if (ts.isStringLiteralLike(node) && /^\.\.?\/.+\.[A-Za-z0-9]+$/.test(node.text) && text.includes('import.meta.url') && ts.isArrayLiteralExpression(node.parent)) named.add(posix.join(posix.dirname(file), node.text))
    })
  }
  const found = [...new Set([...named].map(tidyPath))].filter((path) => isServerPath(path) && !SOURCE.test(path) && !path.split('/').some((part) => part === 'node_modules' || part.startsWith('.')) && existsSync(join(root, path)))
  // A folder that is taken whole takes what is below it.
  const files = found.filter((path) => !found.some((other) => path.startsWith(`${other}/`))).sort()
  const loads = (pattern: RegExp): boolean => [...packages].some((name) => pattern.test(name))
  return { files, connects: loads(CLIENT), serves: own.some(({ text }) => /\bcreateServer\b|\.listen\s*\(/.test(text)), web: loads(WEB) }
}

const isPort = (port: number): boolean => port >= SERVER_PORTS.min && port <= SERVER_PORTS.max

const readText = (path: string): string => {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return ''
  }
}

/** The port the project's own papers name: the first local http address of README.md, else the Dockerfile's `EXPOSE`. */
export function guessPort (root: string): { port: number, from: 'readme' | 'dockerfile' } | undefined {
  for (const match of readText(join(root, 'README.md')).matchAll(/(?:http:\/\/(?:127\.0\.0\.1|localhost)|(?<![\w./-])localhost):(\d+)/g)) {
    if (isPort(Number(match[1]))) return { port: Number(match[1]), from: 'readme' }
  }
  for (const match of readText(join(root, 'Dockerfile')).matchAll(/^\s*EXPOSE\s+(\d+)/gim)) {
    if (isPort(Number(match[1]))) return { port: Number(match[1]), from: 'dockerfile' }
  }
  return undefined
}

/** The `start` script of `pkg` as one file run by `bare` or `node`, or undefined. */
export function serverStart (root: string, pkg: Fields): StartLine | undefined {
  const scripts = pkg['scripts']
  const start = isFields(scripts) ? scripts['start'] : undefined
  const line = typeof start === 'string' ? startLine(start) : undefined
  return line !== undefined && isFile(join(root, line.run)) ? line : undefined
}
