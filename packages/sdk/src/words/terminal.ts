// What the SDK says of a project that is a program of the terminal. What its page says is in `terminal/page/launch.ts`.
import { RUNNERS } from './server.ts'
import { orList, shown } from './shared.ts'

/** The first version of each plugin that gives a program a terminal. */
const TERMINAL_SINCE: Readonly<Record<string, string>> = { 'orivon-bare-wasm': '0.3.0' }

export const terminalKind = (value: unknown, kinds: readonly string[]): string => `terminal.kind must be ${orList(kinds)}, not ${shown(value)}`
export const terminalWithOthers = (key: string): string => `a project has "terminal" or "${key}", never both: the page of a terminal program is the SDK's own`
export const terminalNoRunner = (runner: string): string => {
  const plugin = Object.hasOwn(RUNNERS, runner) ? RUNNERS[runner] as string : undefined
  return plugin === undefined
    ? `no installed plugin gives a program run with ${shown(runner)} a terminal: install the plugin that does, or correct terminal.with`
    : `no installed plugin gives a program run with ${shown(runner)} a terminal, which ${plugin} does from ${TERMINAL_SINCE[plugin] as string}: npm install -D ${plugin}@latest`
}
export const terminalTwoRunners = (runner: string, first: string): string => `also gives a program run with ${shown(runner)} a terminal, as ${first} does: leave one out in "plugins" of orivon.json`

const KIND_TEXT: Readonly<Record<string, string>> = { command: 'a command', screen: 'a full-screen program', service: 'a service' }

export const initTerminalProject = 'a program of the terminal'
export const initTerminalFound = (run: string, runner: string, from: string, kind: string): string =>
  `A program with no pages of its own found: ${from} runs ${run} with ${runner}. It is taken for ${KIND_TEXT[kind] as string}, and its page is a terminal`
export const INIT_FROM_START = 'package.json\'s "start"'
export const INIT_FROM_BIN = 'package.json\'s "bin"'
export const initTerminalArgs = (args: readonly string[]): string => `it starts with ${args.map((one) => (/[\s"']/.test(one) ? JSON.stringify(one) : one)).join(' ')} (terminal.args), as ${INIT_FROM_START} says`
export const initTerminalOtherBins = (names: readonly string[]): string => `"bin" names other programs too, and a site has one: ${names.join(', ')}`
export const initTerminalFiles = (files: readonly string[]): string => (files.length === 0
  ? 'no file it reads by path was found: list any in terminal.files'
  : `files it reads by path, copied into the site: ${files.join(', ')} (terminal.files)`)
export const initTerminalEnds = 'it runs in the tab and ends with it: nothing of a site runs while no tab shows it'
export const initTerminalDaemon = 'it starts a daemon (bare-daemon), which goes on after the program that started it: a program in a tab starts none, so that part of it fails'
export const initTerminalAskKind = (run: string): string => `what ${run} is: command, screen (a full-screen program) or service (it runs until it is stopped)`
export const initTerminalBadKind = (value: string, kinds: readonly string[]): string => `--kind must be ${orList(kinds)}, not ${shown(value)}`
export const initKindNotHere = '--kind is only for a program of the terminal that package.json runs with bare, in "start" or "bin"'
export const initTerminalPear = (script: string, command: string): string =>
  `"${script}" runs ${shown(command)}, and a site has no \`pear\` command, nor the Pear global it gives a program: start the program with bare (\`"start": "bare index.js"\`), with pear-runtime for what the global did, and run init again`
