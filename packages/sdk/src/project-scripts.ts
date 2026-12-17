// How a project runs its own scripts: the package manager it shows, the command that installs with it, and which script of its
// package.json runs a command a row of the table gives. `init` writes that script's run instead of the bare command, so the build
// and the dev server are the ones the project's own team runs (a type check before the bundler, a flag the project's script adds).
// Nothing here reads a file.
import { isFields } from './findings.ts'
import type { Fields } from './findings.ts'

export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun'

const MANAGERS: readonly PackageManager[] = ['pnpm', 'yarn', 'bun', 'npm']
/** The lock file each manager writes at the root of a project, in the order they are tried when a project holds more than one. */
const LOCK_FILES: readonly (readonly [string, PackageManager])[] = [['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'yarn'], ['bun.lock', 'bun'], ['bun.lockb', 'bun'], ['package-lock.json', 'npm'], ['npm-shrinkwrap.json', 'npm']]
/** The names of the scripts that build a site and that serve it while it is edited, the ones a project calls them by, in the order they win. */
export const USUAL_BUILD: readonly string[] = ['build', 'generate']
export const USUAL_DEV: readonly string[] = ['dev', 'start', 'develop', 'serve']

/** A script name the shell reads as one word: nothing it would split or take for an option. */
const PLAIN_NAME = /^[A-Za-z0-9_][A-Za-z0-9_:.-]*$/
/** What joins one command to the next inside the text of a script. */
const JOINS = /&&|\|\||[;&|]/

/** The package manager `pkg` names in `packageManager` (`pnpm@9.15.0` is pnpm), else the one whose lock file is in `files`; undefined when neither shows one. */
export function namedManagerOf (pkg: Fields, files: readonly string[]): PackageManager | undefined {
  const named = typeof pkg['packageManager'] === 'string' ? pkg['packageManager'].split('@')[0] : undefined
  const declared = MANAGERS.find((manager) => manager === named)
  return declared ?? LOCK_FILES.find(([file]) => files.includes(file))?.[1]
}

/** The package manager `namedManagerOf` finds, else npm. */
export const packageManagerOf = (pkg: Fields, files: readonly string[]): PackageManager => namedManagerOf(pkg, files) ?? 'npm'

/** The command that installs what a project's package.json names, as the program and its arguments: the same form for the four managers. */
export const installCommand = (manager: PackageManager): [string, string[]] => [manager, ['install']]

/** What runs a program a project installed, before its name: pnpm's own exec where pnpm installs, since npx starts the Windows launcher pnpm writes by a quoted name, and cmd then takes the current folder for the launcher's. */
export const runInstalled = (manager: PackageManager): string => (manager === 'pnpm' ? 'pnpm exec' : 'npx')

/** The command that runs the script `name` of a project: the same form for the four managers. */
export const runScript = (manager: PackageManager, name: string): string => `${manager} run ${name}`

const squeezed = (text: string): string => text.trim().split(/\s+/).join(' ')

/** The name of the script of `pkg` whose text holds `command` as a command of its own, the one called by a name of `usual` first, else the first in the file; undefined when none does. */
export function scriptRunning (pkg: Fields, command: string, usual: readonly string[]): string | undefined {
  const scripts = pkg['scripts']
  if (!isFields(scripts)) return undefined
  const wanted = squeezed(command)
  const runs = Object.keys(scripts).filter((name) => {
    const text = scripts[name]
    return PLAIN_NAME.test(name) && typeof text === 'string' && text.split(JOINS).some((part) => squeezed(part) === wanted)
  })
  return usual.find((name) => runs.includes(name)) ?? runs[0]
}
