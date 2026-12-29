// The scripts of an Electron app's package.json, read for the two commands of the `electron` block. `build` is the widest
// script that builds the page and does nothing more: from a script that runs the config writing the page, up through each
// script that runs it, as long as that one starts no Electron, packages no app and keeps nothing running (`pack`, not
// `pack:renderer`, and not a `build` that ends in electron-builder). `start` is a script that serves the page with its
// tool's dev server and starts no Electron, with the address it serves. A script's text is read as the shell splits it
// into commands and words; a file a script runs with node is read with detection's scanner, for whether it starts
// Electron or packages the app.
import { readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import { isFields } from '../findings.ts'
import type { Fields } from '../findings.ts'
import { scanSource } from '../detect/scan.ts'
import { USUAL_BUILD, USUAL_DEV } from '../project-scripts.ts'
import { USUAL_CONFIG, isFile } from './init-electron-configs.ts'
import type { Config, Tool } from './init-electron-configs.ts'

/** One command of a script: its words, quotes taken off. */
export type Step = readonly string[]

/** A script name the shell reads as one word, which `<manager> run <name>` can run. */
const PLAIN_NAME = /^[A-Za-z0-9_][A-Za-z0-9_:.-]*$/
/** Programs that start Electron or package an app. */
const SHIPPING = new Set(['electron', 'electron-builder', 'electron-forge', 'electron-packager', 'electron-rebuild', 'electron-vite', 'electronmon', 'nextron'])
/** Packages a file run with node imports to start Electron or package an app. */
const SHIPPING_PACKAGE = /^(?:electron-builder|electron-packager|electron-rebuild|electron-forge|@electron\/(?:packager|rebuild)|@electron-forge\/.+)$/
const PREFIXES = new Set(['npx', 'pnpx', 'bunx', 'cross-env', 'cross-env-shell'])
const MANAGERS = new Set(['npm', 'pnpm', 'yarn', 'bun'])
const RUN_ALL = new Set(['run-p', 'run-s', 'npm-run-all'])
const NODE = new Set(['node', 'tsx', 'ts-node'])
/** Scripts that build only on the way to something else, by how their names begin. */
const NO_BUILD = /^(?:pre|post)?(?:tests?|e2e|lint|format|check|verify|validate|typecheck|start|serve|dev|watch|preview|debug|deploy|publish|release|dist|ci|storybook|install|prepare|prepublish|prepack|version|clean|analyze|benchmark|coverage|i18n|generate|gen|codegen|bundle-analyze|web)(?=$|[:._-])/i
/** Programs that keep running until they are stopped. */
const LASTING = new Set(['nodemon', 'serve', 'http-server', 'live-server', 'browser-sync', 'chokidar', 'watch'])
/** The flags that take the next word as their value, of the bundlers and of the package managers. */
const TOOL_VALUES = new Set(['--config', '-c', '--mode', '-m', '--port', '--host', '--base', '--project', '-p', '--env', '--config-name', '--entry', '--output-path', '-o'])
const MANAGER_VALUES = new Set(['--filter', '-F', '--prefix', '-C', '--dir', '--workspace', '-w', '--cwd'])
const RUN_ALL_VALUES = new Set(['--npm-path'])

/** The commands of a script's text, each its words: split where the shell runs another command, quotes taken off. */
export function stepsOf (text: string): Step[] {
  const steps: string[][] = []
  let words: string[] = []
  let word = ''
  let started = false
  let quote: string | undefined
  const endWord = (): void => {
    if (started) words.push(word)
    word = ''
    started = false
  }
  const endStep = (): void => {
    endWord()
    if (words.length > 0) steps.push(words)
    words = []
  }
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at] as string
    if (quote !== undefined) {
      if (char === quote) quote = undefined
      else word += char === '\\' && quote === '"' && at + 1 < text.length ? text[(at += 1)] : char
    } else if (char === '"' || char === '\'') {
      quote = char
      started = true
    } else if (/\s/.test(char)) {
      endWord()
    } else if (char === '&' || char === '|' || char === ';') {
      endStep()
      if (text[at + 1] === char) at += 1
    } else {
      word += char === '\\' && at + 1 < text.length ? text[(at += 1)] : char
      started = true
    }
  }
  endStep()
  return steps
}

/** The program a step runs and its arguments, past the environment it sets and a runner such as npx or cross-env. */
function commandOf (step: Step): Step {
  let at = 0
  while (at < step.length) {
    const word = step[at] as string
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(word) || PREFIXES.has(word) || (PREFIXES.has(step[0] ?? '') && word.startsWith('-'))) at += 1
    else if ((word === 'pnpm' || word === 'yarn') && step[at + 1] === 'exec') at += 2
    else break
  }
  return step.slice(at)
}

/** The value of the flag `long` (or `short`) of a step: `--config x`, `--config=x` or `-c x`. */
function flag (args: Step, long: string, short?: string): string | undefined {
  for (let at = 0; at < args.length; at += 1) {
    const word = args[at] as string
    if (word.startsWith(`${long}=`)) return word.slice(long.length + 1)
    if ((word === long || word === short) && at + 1 < args.length) return args[at + 1]
  }
  return undefined
}

/** The words of a step that are neither a flag nor the value of one of `values`. */
function positionals (args: Step, values: ReadonlySet<string> = TOOL_VALUES): string[] {
  const found: string[] = []
  for (let at = 0; at < args.length; at += 1) {
    const word = args[at] as string
    if (word === '--') return [...found, ...args.slice(at + 1)]
    if (word.startsWith('-')) {
      if (values.has(word)) at += 1
    } else {
      found.push(word)
    }
  }
  return found
}

const OWN_TOOLS: Readonly<Record<string, { tool: Tool, builds: string, serves?: string }>> = {
  'electron-vite': { tool: 'bundle', builds: 'build' },
  'react-scripts': { tool: 'react', builds: 'build', serves: 'start' },
  'react-app-rewired': { tool: 'react', builds: 'build', serves: 'start' },
  craco: { tool: 'react', builds: 'build', serves: 'start' },
  ng: { tool: 'angular', builds: 'build', serves: 'serve' },
  'vue-cli-service': { tool: 'vue', builds: 'build', serves: 'serve' },
  'react-router': { tool: 'router', builds: 'build', serves: 'dev' },
  rspack: { tool: 'webpack', builds: 'build', serves: 'serve' },
  parcel: { tool: 'parcel', builds: 'build' }
}

/** What a step does with a bundler: the tool, the config it names, and whether it builds or serves. */
interface ToolRun { tool: Tool, config?: string, builds: boolean, serves: boolean, port?: number, host?: string }

function toolRunOf (step: Step): ToolRun | undefined {
  const [program, ...args] = commandOf(step)
  const watching = args.includes('--watch') || args.includes('-w')
  const port = Number(flag(args, '--port'))
  const host = flag(args, '--host')
  const served = { ...(Number.isInteger(port) && port > 0 ? { port } : {}), ...(host === undefined ? {} : { host }) }
  const config = flag(args, '--config', '-c')
  const named = config === undefined ? {} : { config }
  if (program === 'webpack' || program === 'webpack-cli' || program === 'webpack-dev-server') {
    const serves = program === 'webpack-dev-server' || positionals(args).some((word) => word === 'serve' || word === 'server')
    return { tool: 'webpack', ...named, builds: !serves && !watching, serves, ...served }
  }
  if (program === 'vite') {
    const command = positionals(args)[0]
    return { tool: 'vite', ...named, builds: command === 'build' && !watching, serves: command === undefined || command === 'dev' || command === 'serve', ...served }
  }
  // The tools with a place of their own for what they write (`init-electron-tools.ts`), by the command that builds and the one that serves.
  const own = program === undefined ? undefined : OWN_TOOLS[program]
  if (own !== undefined) {
    const command = positionals(args)[0]
    return { tool: own.tool, ...named, builds: command === own.builds && !watching, serves: own.serves !== undefined && command === own.serves, ...served }
  }
  if (program === 'tsc' || program === 'tsgo') {
    const project = flag(args, '--project', '-p') ?? (args.includes('-b') || args.includes('--build') ? positionals(args)[0] : undefined)
    return { tool: 'tsc', ...(project === undefined ? {} : { config: project }), builds: !watching && !args.includes('--noEmit'), serves: false }
  }
  return undefined
}

const normalized = (path: string): string => posix.normalize(path.replaceAll('\\', '/')).replace(/^\.\//, '')

/** Whether `run` is its tool reading `config`: the file it names, or the tool's usual config at the project's root. */
function runsConfig (run: ToolRun, config: Config): boolean {
  if (run.tool !== config.tool) return false
  const usual = (USUAL_CONFIG as Partial<Record<Tool, RegExp>>)[config.tool]
  if (usual === undefined) return true
  if (run.config === undefined) return usual.test(config.file)
  const named = normalized(run.config)
  return named === config.file || (config.tool === 'tsc' && normalized(posix.join(named, 'tsconfig.json')) === config.file)
}

/** The scripts of a package.json, by name, in its order. */
export function scriptsOf (pkg: Fields): Readonly<Record<string, string>> {
  const scripts = pkg['scripts']
  return isFields(scripts) ? Object.fromEntries(Object.entries(scripts).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) : {}
}

/** The configs the scripts name with --config, or -p for tsc, by tool. */
export function namedConfigs (scripts: Readonly<Record<string, string>>): { tool: Tool, file: string }[] {
  return Object.values(scripts).flatMap((text) => stepsOf(text).flatMap((step) => commandsIn(step))).flatMap((step) => {
    const run = toolRunOf(step)
    if (run?.config === undefined) return []
    const file = normalized(run.tool === 'tsc' && !run.config.endsWith('.json') ? posix.join(run.config, 'tsconfig.json') : run.config)
    return [{ tool: run.tool, file }]
  })
}

/** A step and the commands it runs as its arguments, as concurrently does. */
function commandsIn (step: Step): Step[] {
  const [program, ...args] = commandOf(step)
  return program === 'concurrently' ? [step, ...positionals(args, new Set(['--names', '-n', '--prefix', '-p'])).flatMap((text) => stepsOf(text))] : [step]
}

/** A name pattern of npm-run-all (`pack:*`, `build:**`) or a pattern of pnpm (`/^pack:(main|renderer)$/`) as an expression. */
function patternOf (pattern: string): RegExp {
  const regex = /^\/(.+)\/$/.exec(pattern)
  if (regex !== null) {
    try {
      return new RegExp(regex[1] as string)
    } catch {
      return /$^/
    }
  }
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^:]*').replace(/\u0000/g, '.*')
  return new RegExp(`^${escaped}$`)
}

/** The names of the scripts one step runs: through a package manager's `run`, a manager's own script shorthand, or npm-run-all. */
function callsOf (step: Step, scripts: Readonly<Record<string, string>>): string[] {
  const [program, ...args] = commandOf(step)
  const names = Object.keys(scripts)
  const matching = (pattern: string): string[] => names.filter((name) => patternOf(pattern).test(name))
  if (program !== undefined && RUN_ALL.has(program)) return positionals(args, RUN_ALL_VALUES).flatMap(matching)
  if (program === undefined || !MANAGERS.has(program)) return []
  const words = positionals(args, MANAGER_VALUES)
  const [first, second] = words
  if (first === 'run' || first === 'run-script') return second === undefined ? [] : program === 'pnpm' ? matching(second) : names.filter((name) => name === second)
  return program !== 'npm' && first !== undefined && Object.hasOwn(scripts, first) ? [first] : []
}

/** Reading and deciding over the scripts of one project. */
export interface Scripts {
  /** The widest script that builds with one of `producers` and packages nothing, else the usual build script when it packages nothing. */
  build: (producers: readonly Config[]) => string | undefined
  /** A script that serves the page with the dev server of one of `producers`, and the address it serves. */
  start: (producers: readonly Config[]) => { name: string, address: string } | undefined
}

export function scriptsReader (root: string, scripts: Readonly<Record<string, string>>): Scripts {
  const names = Object.keys(scripts).filter((name) => PLAIN_NAME.test(name))
  const stepsOfScript = (name: string): Step[] => stepsOf(scripts[name] ?? '').flatMap(commandsIn)
  const nodeShips = (step: Step): boolean => {
    const [program, ...args] = commandOf(step)
    const file = program !== undefined && NODE.has(program) ? positionals(args, new Set(['--require', '-r', '--import', '--loader'])).at(0) : undefined
    if (file === undefined || !isFile(join(root, file))) return false
    const scan = scanSource(readFileSync(join(root, file), 'utf8'), file)
    return scan.uses.some((use) => use.module === 'electron') || scan.imports.some((loaded) => SHIPPING_PACKAGE.test(loaded.specifier))
  }
  /** Whether a step keeps running: a dev server, a watch, or a program made to. */
  const lastingStep = (step: Step): boolean => {
    const [program, ...args] = commandOf(step)
    return toolRunOf(step)?.serves === true || (program !== undefined && (LASTING.has(program) || (!MANAGERS.has(program) && (args.includes('--watch') || args.includes('-w')))))
  }
  // electron-vite's own build writes the files and packages nothing; an `electron:` command of Vue's packages or opens the app.
  const shippingStep = (step: Step): boolean => {
    const [program = '', first = ''] = commandOf(step)
    return (SHIPPING.has(program) && !(program === 'electron-vite' && first === 'build')) || (program === 'vue-cli-service' && first.startsWith('electron:')) || nodeShips(step)
  }
  /** Whether a script, or one it runs, has a step `test` holds for; `memo` keeps each script's answer. */
  const reaches = (name: string, test: (step: Step) => boolean, memo: Map<string, boolean>): boolean => {
    const known = memo.get(name)
    if (known !== undefined) return known
    memo.set(name, false)
    const found = stepsOfScript(name).some((step) => test(step) || callsOf(step, scripts).some((called) => reaches(called, test, memo)))
    memo.set(name, found)
    return found
  }
  const shipped = new Map<string, boolean>()
  const lasted = new Map<string, boolean>()
  /** Whether a script starts Electron or packages the app; and whether it does that or keeps running, which a build never does. */
  const ships = (name: string): boolean => reaches(name, shippingStep, shipped)
  const buildsOnly = (name: string): boolean => !NO_BUILD.test(name) && !ships(name) && !reaches(name, lastingStep, lasted)
  const pick = (found: readonly string[], usual: readonly string[]): string | undefined => usual.find((name) => found.includes(name)) ?? found[0]
  const runs = (name: string, producers: readonly Config[], wanted: 'builds' | 'serves'): ToolRun | undefined => stepsOfScript(name).map(toolRunOf)
    .find((run) => run !== undefined && run[wanted] && producers.some((config) => runsConfig(run, config)))

  return {
    build (producers) {
      let at = pick(names.filter((name) => buildsOnly(name) && runs(name, producers, 'builds') !== undefined), USUAL_BUILD)
      if (at === undefined) return pick(names.filter((name) => USUAL_BUILD.includes(name) && buildsOnly(name)), USUAL_BUILD)
      const climbed = new Set([at])
      for (;;) {
        const from: string = at
        const parents = names.filter((name) => !climbed.has(name) && buildsOnly(name) && stepsOfScript(name).some((step) => callsOf(step, scripts).includes(from)))
        const next = pick(parents, USUAL_BUILD)
        if (next === undefined) return at
        climbed.add(next)
        at = next
      }
    },
    start (producers) {
      const serving = names.filter((name) => !ships(name) && runs(name, producers, 'serves') !== undefined)
      const name = pick(serving, USUAL_DEV)
      if (name === undefined) return undefined
      const run = runs(name, producers, 'serves') as ToolRun
      const server = producers.find((config) => runsConfig(run, config))?.server
      const port = run.port ?? server?.port ?? (run.tool === 'vite' ? 5173 : 8080)
      return { name, address: `http://${run.host ?? server?.host ?? 'localhost'}:${String(port)}` }
    }
  }
}
