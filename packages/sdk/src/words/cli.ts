// The command line itself: the help text, and what a wrong command line is told.
import { shown } from './shared.ts'

/** Each command's usage and what it does, as `help` prints them; docs/cli.md carries both and a test keeps the two equal. */
export const HELP_ROWS: readonly (readonly [string, string])[] = [
  ['init <dir> --template <name> [--<question> <answer>]... [--yes]', 'write a new project from a template, hashed and ready to check; each question has a flag, --yes asks nothing'],
  ['init [--build <command>] [--output <folder>] [--dev <command>] [--dev-url <address>] [--yes]', 'add Orivon to the project in this folder: detect its framework and write orivon.json'],
  ['init [--framework <name>] [--lang <ts|js>] [--yes]', 'in a folder that holds no project, write a new Web3site from a framework template and install it'],
  ['init --desktop [--framework <name>] [--lang <ts|js>] [--dry-run] [--yes]', 'add a desktop app to the Web3site in this folder, or write a new Web3site with one; --dry-run names what it would write and writes nothing'],
  ['build [--no-run] [--full] [--config <path>]', 'run the project\'s build command, copy its output to <out>, fit its pages and declare the bundle; --no-run builds from an output already there'],
  ['check [--target <commit|version>] [--score-hints] [--config <path>]', 'read the manifest the way the browser does and say what it refuses'],
  ['doctor [--config <path>]', 'check this computer and this project folder'],
  ['hash [--check] [--config <path>]', 'write assets[], the hash of each module and the ddoc from the site folder; --check writes nothing and fails when any is stale'],
  ['pack [--kubo] [--config <path>]', 'write the site folder as a CAR file and print its CID and pkg-hash'],
  ['release github-ipns [--yes] [--repo <owner/name>] [--pull-request] [--config <path>]', 'set up publishing by GitHub, with a key kept online by GitHub, and write the first file to upload'],
  ['release ipns [--config <path>]', 'build and pack the site, sign it under the project\'s IPNS name and write the one file to upload'],
  ['listing [--interactions-id <n>] [--config <path>]', 'write the Store listing draft for the packed bundle and say whether the Store\'s reader accepts it'],
  ['test [--live] [--code <CODE>] [--entry <id>] [--config <path>]', 'run the official vectors of each code a page integration declares, through the browser\'s own host and runner'],
  ['start [--no-watch] [--recipe] [--no-run] [--full] [--config <path>]', 'keep the hash fresh and say where to load the folder in Orivon, or proxy your dev server'],
  ['dev [--no-watch] [--recipe] [--no-run] [--full] [--config <path>]', 'the older name for start'],
  ['linux <setup|libs|env|pkg-config|data|record|native> [...]', 'the compiler, C library and libraries for a build of one\'s own of a Linux program'],
  ['preview [--port <n>] [--quiet] [--config <path>]', 'serve the site folder on 127.0.0.1 and answer each path the way Orivon answers an installed site']
]
const HELP_WIDTH = Math.max(...HELP_ROWS.map(([usage]) => usage.length)) + 3

export const HELP = [
  'usage: orivon-sdk <command> [options]',
  '',
  ...HELP_ROWS.map(([usage, what]) => `  ${usage.padEnd(HELP_WIDTH)}${what}`),
  '',
  `  ${'--version, -v'.padEnd(HELP_WIDTH)}print the SDK version and the Orivon it is synced to`,
  '',
  'exit codes: 0 nothing found, 1 problems found, 2 the command line was wrong'
].join('\n')

export const noCommand = 'no command given'
export const unknownCommand = (name: string): string => `there is no command ${shown(name)}`
export const unknownOption = (command: string, option: string): string => `${command} has no option ${option}`
export const optionNeedsValue = (option: string): string => `${option} needs a value`
export const optionTakesNoValue = (option: string): string => `${option} takes no value`
export const optionRepeated = (option: string): string => `${option} is given more than once: give it one time`
export const unexpectedArgument = (command: string, argument: string): string => `${command} takes no argument, got ${shown(argument)}`
export const missingArgument = (command: string, name: string): string => `${command} needs <${name}>`
export const unknownTarget = (wanted: string, known: readonly string[]): string => `${shown(wanted)} is no Orivon this SDK holds a compatibility entry for; known: ${known.join(', ')}`
export const usageError = (message: string): string => `usage error: ${message}`
/** The line `--version` and `-v` print: this package's version, then the Orivon it is synced to, worded as the `doctor` row words it. */
export const versionLine = (sdk: string, synced: string): string => `orivon-sdk ${sdk} · ${synced}`
