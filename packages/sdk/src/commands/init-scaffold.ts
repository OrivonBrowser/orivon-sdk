// `orivon-sdk init` in a folder that holds no project yet: a new Web3site from a framework template (`templates/web3site-<framework>`
// in TypeScript, `web3site-<framework>-js` in JavaScript), merged into the folder's package.json and installed with the package
// manager the folder already uses. A package.json with no name gets the folder's (`packageNameFor`). It writes nothing over a file
// that is there: one such file, and nothing at all is written.
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import type { Parsed } from '../args.ts'
import { isFields, problem } from '../findings.ts'
import type { Fields } from '../findings.ts'
import type { Io } from '../main.ts'
import { installCommand, packageManagerOf, runInstalled } from '../project-scripts.ts'
import type { PackageManager } from '../project-scripts.ts'
import { ASKS, TEMPLATE_FILE, projectFiles, projectPath } from '../scaffold.ts'
import { STATE_FOLDER } from '../project-settings.ts'
import { packageNameFor } from '../site-project.ts'
import { SDK_VERSION } from '../version.ts'
import * as words from '../words.ts'
import { STATE_LINES, ignoreFolders } from './init-ignore.ts'
import { inviteProject } from './init-visitor.ts'

/** The `kind` a template.json gives a framework template, which `init <dir> --template` does not list. */
export const WEB3SITE_KIND = 'web3site'
/** The flags that choose the template of a new project. */
export const CHOICE_FLAGS: readonly string[] = ['framework', 'lang']
export const FRAMEWORK_NAMES: Readonly<Record<string, string>> = { react: 'React', next: 'Next.js', vue: 'Vue', svelte: 'Svelte' }
export const LANG_NAMES: Readonly<Record<string, string>> = { ts: 'TypeScript', js: 'JavaScript' }
const DEFAULTS: Readonly<Record<string, string>> = { framework: 'react', lang: 'ts' }
/** The files of a framework template that describe and test it (the lock its smoke installs from among them), and its own licence: none goes into a project. */
const TEMPLATE_ONLY = new Set([TEMPLATE_FILE, 'smoke.test.ts', 'smoke.test.mts', 'smoke.lock.json', 'README.md', 'LICENSE'])
/** The folder of a framework template that holds its desktop shell, which `init --desktop` adds (`init-desktop.ts`) and a project written without it never gets. */
export const SHELL_FOLDER = 'desktop'
const PACKAGE_FILE = 'package.json'
const IGNORE_FILE = '.gitignore'
const DEPENDENCY_LISTS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']
/** The lists npm keeps in name order, as a new member is put in order too. */
const SORTED_LISTS = new Set(['dependencies', 'devDependencies'])
/** The package a new project installs `orivon-sdk` as, so `npx orivon-sdk start` runs the version that wrote it. */
const SDK_PACKAGE = 'orivon-sdk'

/** The folder of the template for `framework` written in `lang`. */
export const templateFolder = (framework: string, lang: string): string => `web3site-${framework}${lang === 'js' ? '-js' : ''}`

function usage (io: Io, message: string): number {
  io.err(words.usageError(message))
  return 2
}

/** Why `init` takes no new project of this framework in this language: an unknown name, or a template this version does not hold. */
function refusal (flag: string, value: string, templatesRoot: string): string | undefined {
  if (flag === 'lang') return words.INIT_LANGS.includes(value) ? undefined : words.initChoiceUnknown('lang', value, words.INIT_LANGS)
  if (!words.INIT_FRAMEWORKS.includes(value)) return words.initChoiceUnknown('framework', value, words.INIT_FRAMEWORKS)
  return existsSync(join(templatesRoot, templateFolder(value, 'ts'), TEMPLATE_FILE)) ? undefined : words.initFrameworkNotYet(FRAMEWORK_NAMES[value] as string)
}

/** The framework and the language of the new project, from the flags, `--yes` or a person at a terminal; a number is the exit code, after what it printed. */
export async function choose (parsed: Parsed, io: Io, templatesRoot: string): Promise<Record<string, string> | number> {
  for (const flag of CHOICE_FLAGS) {
    const given = parsed.values[flag]
    const refused = given === undefined ? undefined : refusal(flag, given, templatesRoot)
    if (refused !== undefined) return usage(io, refused)
  }
  const yes = parsed.switches.has('yes')
  const terminal = io.ask !== undefined && io.scripted !== true
  if (!yes && !terminal && CHOICE_FLAGS.some((flag) => parsed.values[flag] === undefined)) return usage(io, words.initScaffoldNeedsChoice)
  const chosen: Record<string, string> = {}
  for (const flag of CHOICE_FLAGS) {
    const fallback = DEFAULTS[flag] as string
    const given = parsed.values[flag] ?? (yes ? fallback : undefined)
    if (given !== undefined || io.ask === undefined) {
      chosen[flag] = given ?? fallback
      continue
    }
    for (let asked = 0; chosen[flag] === undefined; asked += 1) {
      if (asked === ASKS) return 1
      const line = await io.ask(words.initPrompt(flag === 'lang' ? words.initAskLang : words.initAskFramework, fallback))
      if (line === undefined) {
        io.out(words.findingLine(problem(flag, words.initNoAnswer(flag))))
        return 1
      }
      const value = line.trim() === '' ? fallback : line.trim().toLowerCase()
      const refused = refusal(flag, value, templatesRoot)
      if (refused === undefined) chosen[flag] = value
      else io.out(words.findingLine(problem(flag, refused)))
    }
  }
  return chosen
}

/** The path a new file at `path` would be written over: the file itself, or a file where one of its folders goes. */
function clashOf (root: string, path: string): string | undefined {
  const parts = path.split('/')
  for (let at = 1; at <= parts.length; at += 1) {
    const here = parts.slice(0, at).join('/')
    if (!existsSync(join(root, here))) return undefined
    if (at < parts.length && !statSync(join(root, here)).isDirectory()) return here
  }
  return path
}

/** The name `init` gave a project whose package.json had none, and whether it is made from the folder's name (`packageNameFor`). */
export interface Named {
  name: string
  fromFolder: boolean
}

/**
 * `template`, the package.json of a template, with a `name` first for the project in the folder `folder` whose own package.json (`own`,
 * none when there is no file) has none: its folder's name as npm takes it. A project that has a name gets `template` as it is.
 */
export function withName (template: Fields, own: Fields | undefined, folder: string): { template: Fields, named?: Named } {
  if (own?.['name'] !== undefined) return { template }
  const named = packageNameFor(folder)
  return { template: { name: named.name, ...template }, named }
}

const sortedOf = (fields: Fields): Fields => Object.fromEntries(Object.entries(fields).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))

/**
 * The folder's package.json (`own`, none when there is no file) with what the template's (`template`) adds: each key and each
 * member of an object the file lacks, and each package `tool` names that no dependency list names. A key the file has keeps its
 * value; `kept` names those the template would have set otherwise, and a package of the template that any list names already
 * counts as set. `added` is empty for a new file.
 */
export function mergePackage (own: Fields | undefined, template: Fields, tool: Readonly<Record<string, string>>): { pkg: Fields, added: string[], kept: string[] } {
  const pkg: Fields = own === undefined ? {} : structuredClone(own)
  const added: string[] = []
  const kept: string[] = []
  const listOf = (name: string): string | undefined => DEPENDENCY_LISTS.find((list) => isFields(pkg[list]) && Object.hasOwn(pkg[list], name))
  const devDependencies = isFields(template['devDependencies']) ? template['devDependencies'] : {}
  const wanted: Fields = { ...template, devDependencies: { ...devDependencies, ...Object.fromEntries(Object.entries(tool).filter(([name]) => listOf(name) === undefined)) } }
  for (const [key, value] of Object.entries(wanted)) {
    const mine = pkg[key]
    if (!isFields(value)) {
      if (mine === undefined) {
        pkg[key] = value
        if (own !== undefined) added.push(key)
      } else if (mine !== value) {
        kept.push(key)
      }
      continue
    }
    if (mine !== undefined && !isFields(mine)) {
      kept.push(key)
      continue
    }
    const into: Fields = isFields(mine) ? mine : {}
    for (const [member, memberValue] of Object.entries(value)) {
      const listed = DEPENDENCY_LISTS.includes(key) ? listOf(member) : Object.hasOwn(into, member) ? key : undefined
      if (listed === undefined) {
        into[member] = memberValue
        if (own !== undefined) added.push(`${key}.${member}`)
      } else if ((pkg[listed] as Fields | undefined)?.[member] !== memberValue && !Object.hasOwn(tool, member)) {
        kept.push(`${listed}.${member}`)
      }
    }
    if (Object.keys(into).length > 0) pkg[key] = SORTED_LISTS.has(key) ? sortedOf(into) : into
  }
  return { pkg, added, kept }
}

/** The folders a template's .gitignore names, each line a folder but the two of the working folder, which name it together. */
const foldersOf = (text: string): string[] => [...new Set(text.split('\n').map((line) => line.trim()).filter((line) => line !== '').map((line) => (STATE_LINES.includes(line) ? STATE_FOLDER : line.replace(/\/$/, ''))))]

/**
 * Runs `program` with `args` in `root`, its lines passed on as they come; why it did not succeed, or undefined when it did. On
 * Windows a package manager is a `.cmd` file only a shell starts, and the shell gets the whole line: it holds plain words alone
 * (`npm install`), and Node warns of a shell handed its arguments apart (DEP0190).
 */
function runInstall (root: string, program: string, args: readonly string[], io: Io): Promise<string | undefined> {
  return new Promise((resolve) => {
    const windows = process.platform === 'win32'
    const [file, given] = windows ? [[program, ...args].join(' '), []] : [program, args]
    const child = spawn(file, given, { cwd: root, env: io.env, stdio: ['ignore', 'pipe', 'pipe'], shell: windows, windowsHide: true })
    createInterface({ input: child.stdout }).on('line', (line) => io.out(line))
    createInterface({ input: child.stderr }).on('line', (line) => io.err(line))
    child.once('error', (error) => resolve(error.message))
    child.once('close', (code, signal) => resolve(code === 0 ? undefined : code === null ? `signal ${String(signal)}` : `exit ${String(code)}`))
  })
}

/** Installs what `root`'s package.json names with `manager`; the exit code, after what it printed. Only for a folder that holds a package.json: npm climbs to one above otherwise. */
export async function installIn (root: string, manager: PackageManager, io: Io): Promise<number> {
  const [program, args] = installCommand(manager)
  const command = [program, ...args].join(' ')
  io.out(words.initInstalling(command))
  const failed = await runInstall(root, program, args, io)
  if (failed === undefined) return 0
  io.out(words.findingLine(problem(PACKAGE_FILE, words.initInstallFailed(command, failed, runInstalled(manager)))))
  return 1
}

/** The page a developer replaces first, as the template's `template.json` names it. */
function pageOf (folder: string): string {
  const meta: unknown = JSON.parse(readFileSync(join(folder, TEMPLATE_FILE), 'utf8'))
  return isFields(meta) && typeof meta['page'] === 'string' ? meta['page'] : 'src/App'
}

/** The files a project gets from the template in `folder`, each by its path there and its path in the project, and those among them `root` already holds something at. */
export function templatePlan (root: string, folder: string): { paths: Array<{ from: string, to: string }>, clashes: string[] } {
  const paths = projectFiles(folder).filter((path) => !TEMPLATE_ONLY.has(path) && !path.startsWith(`${SHELL_FOLDER}/`)).map((path) => ({ from: path, to: projectPath(path) }))
  const clashes = [...new Set(paths.filter(({ to }) => to !== PACKAGE_FILE && to !== IGNORE_FILE).map(({ to }) => clashOf(root, to)).filter((path) => path !== undefined))]
  return { paths, clashes }
}

/**
 * `init` with no project in `io.cwd`: `own` is its package.json, none when it has no such file, and `files` what `listProject` found.
 * `more` runs once the project is written and before it is installed, with the template's folder: what it answers other than 0 ends init.
 */
export async function scaffold (parsed: Parsed, io: Io, own: Fields | undefined, files: readonly string[], templatesRoot: string, more?: (folder: string) => number): Promise<number> {
  const choice = await choose(parsed, io, templatesRoot)
  if (typeof choice === 'number') return choice
  const root = io.cwd
  const folder = join(templatesRoot, templateFolder(choice['framework'] as string, choice['lang'] as string))
  const { paths, clashes } = templatePlan(root, folder)
  if (clashes.length > 0) {
    for (const path of clashes) io.out(words.findingLine(problem(path, words.initScaffoldClash)))
    return 1
  }
  const template: unknown = JSON.parse(readFileSync(join(folder, PACKAGE_FILE), 'utf8'))
  const { template: wanted, named } = withName(isFields(template) ? template : {}, own, basename(root))
  const merged = mergePackage(own, wanted, { [SDK_PACKAGE]: SDK_VERSION })
  const ignoring = existsSync(join(root, IGNORE_FILE))
  const written: string[] = []
  let ignored: string[] = []
  const invited: string[] = []
  try {
    for (const { from, to } of paths) {
      if (to === PACKAGE_FILE) continue
      if (to === IGNORE_FILE && ignoring) {
        ignored = ignoreFolders(root, foldersOf(readFileSync(join(folder, from), 'utf8')))
        continue
      }
      mkdirSync(dirname(join(root, to)), { recursive: true })
      copyFileSync(join(folder, from), join(root, to))
      written.push(to)
    }
    const indent = own === undefined ? '  ' : /^([ \t]+)"/m.exec(readFileSync(join(root, PACKAGE_FILE), 'utf8'))?.[1] ?? '  '
    writeFileSync(join(root, PACKAGE_FILE), `${JSON.stringify(merged.pkg, null, indent)}\n`)
    if (own === undefined) written.push(PACKAGE_FILE)
    inviteProject(root, { ...io, out: (line) => invited.push(line) })
  } catch (error) {
    io.out(words.findingLine(problem(root, words.initCannotWrite((error as Error).message))))
    return 1
  }
  io.out(words.initScaffolding(FRAMEWORK_NAMES[choice['framework'] as string] as string, LANG_NAMES[choice['lang'] as string] as string))
  io.out(words.initWroteProject(written.sort()))
  if (merged.added.length > 0) io.out(words.initPackageAdded(merged.added))
  if (named !== undefined) io.out(words.initNamed(named.name, named.fromFolder, false))
  if (merged.kept.length > 0) io.out(words.initPackageKept(merged.kept))
  if (ignored.length > 0) io.out(words.initIgnored(ignored))
  for (const line of invited) io.out(line)
  const added = more?.(folder) ?? 0
  if (added !== 0) return added
  const manager = packageManagerOf(merged.pkg, files)
  const installed = await installIn(root, manager, io)
  if (installed !== 0) return installed
  for (const line of words.initNextNew(pageOf(folder), runInstalled(manager))) io.out(line)
  return 0
}
