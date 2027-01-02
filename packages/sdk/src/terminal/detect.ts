// What `init` reads of a project that is a program of the terminal: the file `package.json` has `bare` run, in `start` or in `bin`,
// and what kind of program its own code shows it to be. A guess: `init` says it, asks, and writes it where a person corrects it.
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { parseSource } from '../detect/source.ts'
import { isFields } from '../findings.ts'
import type { Fields } from '../findings.ts'
import { ownCode, serverStart } from '../server/detect.ts'
import { isServerPath, tidyPath } from '../server/settings.ts'
import type { TerminalKind } from './settings.ts'

export interface TerminalStartLine {
  run: string
  args: string[]
  env: Record<string, string>
  from: 'start' | 'bin'
  /** The other programs `bin` names, which the site does not have. */
  others: string[]
}

/** Packages whose use draws the whole terminal. */
const SCREENS = new Set(['bare-tui', 'bare-ink', 'ink', 'blessed', 'neo-blessed', 'terminal-kit'])
/** What switches a terminal to its second screen, as a full-screen program does first. */
const SECOND_SCREEN = /\?(?:1049|1047|47)h/
/** Packages of Bare itself: a project that lists one runs its `bin` with it. */
const BARE = ['bare', 'bare-runtime']

const readText = (path: string): string => {
  try {
    return statSync(path).isFile() ? readFileSync(path, 'utf8') : ''
  } catch {
    return ''
  }
}

const lists = (pkg: Fields, names: readonly string[]): boolean =>
  ['dependencies', 'devDependencies'].some((list) => isFields(pkg[list]) && names.some((name) => Object.hasOwn(pkg[list] as Fields, name)))

/** Whether `bare` runs the file: its first line says so, or it names nothing and the project has Bare. */
function runByBare (root: string, file: string, pkg: Fields): boolean {
  const text = readText(join(root, file))
  if (text === '') return false
  const first = /^#!(.*)/.exec(text)?.[1]
  return first === undefined ? lists(pkg, BARE) : /(?:^|[\s/])bare(?:\s|$)/.test(first)
}

/** The program of the terminal `pkg` names: its `start` where `bare` runs one file, else the program of `bin` that has the package's name, or the first. */
export function terminalStart (root: string, pkg: Fields): TerminalStartLine | undefined {
  const line = serverStart(root, pkg)
  const { bin } = pkg
  const name = typeof pkg['name'] === 'string' ? pkg['name'].split('/').pop() as string : 'bin'
  const named = typeof bin === 'string' ? { [name]: bin } : isFields(bin) ? bin : {}
  const programs = Object.entries(named).flatMap(([as, file]) => (isServerPath(file) && runByBare(root, tidyPath(file), pkg) ? [{ as, file: tidyPath(file) }] : []))
  const othersOf = (run: string): string[] => programs.filter((one) => one.file !== run).map((one) => one.as)
  if (line?.runner === 'bare') return { run: line.run, args: line.args, env: line.env, from: 'start', others: othersOf(line.run) }
  const chosen = programs.find((one) => one.as === name) ?? programs[0]
  return chosen === undefined || line !== undefined ? undefined : { run: chosen.file, args: [], env: {}, from: 'bin', others: othersOf(chosen.file) }
}

/** The script of `pkg` that `pear run` starts, which no site has; `start` before `dev`. */
export function pearScript (pkg: Fields): { script: string, command: string } | undefined {
  const scripts = isFields(pkg['scripts']) ? pkg['scripts'] : {}
  for (const script of ['start', 'dev']) {
    const command = scripts[script]
    if (typeof command === 'string' && /^(?:npx\s+)?pear\s+(?:run|dev)\b/.test(command.trim())) return { script, command: command.trim() }
  }
  return undefined
}

/** Whether a call joins a topic as one that others find: `join(topic)` or `join(topic, { server: true })` of a swarm. */
function joinsAsServer (call: ts.CallExpression): boolean {
  if (!ts.isPropertyAccessExpression(call.expression) || call.expression.name.text !== 'join') return false
  const [, options] = call.arguments
  return options !== undefined && ts.isObjectLiteralExpression(options) && options.properties.some((one) => ts.isPropertyAssignment(one) && one.name.getText() === 'server' && one.initializer.kind === ts.SyntaxKind.TrueKeyword)
}

/** What the project's own code from `run` shows: the kind of program, and whether it starts a daemon. */
export function readTerminalCode (root: string, run: string): { kind: TerminalKind, daemon: boolean } {
  const { files, packages } = ownCode(root, run)
  let screen = [...packages].some((name) => SCREENS.has(name))
  let service = false
  for (const { file, text } of files) {
    screen ||= SECOND_SCREEN.test(text)
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const callee = ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : ts.isIdentifier(node.expression) ? node.expression.text : ''
        service ||= callee === 'createServer' || callee === 'listen' || joinsAsServer(node)
      }
      ts.forEachChild(node, visit)
    }
    visit(parseSource(text, file))
  }
  return { kind: screen ? 'screen' : service ? 'service' : 'command', daemon: packages.has('bare-daemon') }
}
