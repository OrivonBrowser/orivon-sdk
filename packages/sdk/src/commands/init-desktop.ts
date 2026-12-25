// `orivon-sdk init --desktop`: one project that is a Web3site in Orivon and a desktop app in Electron. In a folder that holds no
// project it writes the framework template (`init-scaffold.ts`) and the desktop shell, and installs once. In a Web3site it adds
// the shell alone. The shell is the folder `desktop/` of the framework's template: the main file Electron starts, the build
// settings laid over the project's own Vite configuration, and the part of package.json that names the main file, three scripts
// and two packages, and the project's name where it has none, since Electron keeps the app's own folder under it. `orivon.json`
// gains the `electron` block that names the same main file, so in Orivon it runs in the page and its window is the tab; the script
// that builds the page, which `build` runs; and the one that serves it through Vite's dev server, which `start` runs, so an edit
// reaches the open page by Vite's own hot reload. Nothing the developer wrote changes: a file that is there is kept, a key of
// package.json that is set is kept, each is named, and `--dry-run` names all of it and writes nothing.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { Parsed } from '../args.ts'
import { detect, hasDependency } from '../framework-detect.ts'
import { isFields, problem } from '../findings.ts'
import type { Fields, Finding } from '../findings.ts'
import type { Io } from '../main.ts'
import { parseProjectText } from '../project.ts'
import { listProject } from '../project-files.ts'
import { DEFAULTS } from '../project-settings.ts'
import { installCommand, packageManagerOf, runScript } from '../project-scripts.ts'
import type { PackageManager } from '../project-scripts.ts'
import { SDK_VERSION } from '../version.ts'
import * as words from '../words.ts'
import { isElectronApp } from './init-electron.ts'
import { INVITE_FOLDER, ignoreFolders, unignored } from './init-ignore.ts'
import { CHOICE_FLAGS, FRAMEWORK_NAMES, LANG_NAMES, SHELL_FOLDER, choose, mergePackage, scaffold, templateFolder, templatePlan, withName } from './init-scaffold.ts'
import type { Named } from './init-scaffold.ts'
import { initInPlace, readPackage } from './init-site.ts'
import { inviteProject } from './init-visitor.ts'

const PACKAGE_FILE = 'package.json'
const IGNORE_FILE = '.gitignore'
const NEXT = 'next'
/** The libraries whose project Vite builds, which the desktop shell is written for. */
const LIBRARIES = ['react', 'vue', 'svelte']
/** The names Vite reads its configuration from that the build settings can be laid over, in the order Vite tries them. */
const CONFIGS = ['vite.config.js', 'vite.config.mjs', 'vite.config.ts', 'vite.config.mts']
/** The one a finding names when the project has none of them: the one the templates write. */
const USUAL_CONFIG = 'vite.config.ts'
/** The file of the shell that imports the project's configuration, by the start of its name. */
const SETTINGS = 'vite.desktop.config.'
/** The script of the shell that builds the page, the one that serves it while the developer edits, and the page Vite writes when the project's configuration names no other folder. */
const BUILD_SCRIPT = 'desktop:build'
const DEV_SCRIPT = 'desktop:dev'
const BUILT_PAGE = 'dist/index.html'

/** A project as the desktop app is laid over it: what it holds, or would hold once its template is written. */
interface Site {
  framework: string
  /** The name of the project's folder, which names a project whose package.json has no name. */
  folder: string
  pkg: Fields
  /** `orivon.json`, as an object and as the text it was read from. */
  raw: Fields
  rawText: string
  packageText: string | undefined
  /** The text of `.gitignore`, when the project has one. */
  ignore: string | undefined
  /** The files at the root of the project, which show its package manager. */
  files: readonly string[]
  has (path: string): boolean
}

interface Block {
  main: string
  page: string
  build: string
  start: string
}

interface Plan {
  framework: string
  writes: Array<{ to: string, text: string }>
  keptFiles: string[]
  packageText: string
  added: string[]
  kept: string[]
  /** The name given to a project whose package.json has none. */
  named?: Named
  /** The main the developer's package.json names, when it is kept in place of the shell's. */
  ownMain?: string
  block: Block
  projectText: string
  ignored: string[]
  manager: PackageManager
}

function usage (io: Io, message: string): number {
  io.err(words.usageError(message))
  return 2
}

function stop (io: Io, findings: readonly Finding[]): number {
  for (const finding of findings) io.out(words.findingLine(finding))
  return 1
}

const installLine = (manager: PackageManager): string => installCommand(manager).flat().join(' ')
const indentOf = (text: string | undefined): string => (text === undefined ? undefined : /^([ \t]+)"/m.exec(text)?.[1]) ?? '  '
const hasScript = (pkg: Fields | undefined, name: string): boolean => pkg !== undefined && isFields(pkg['scripts']) && typeof pkg['scripts'][name] === 'string'

/** What adding the shell to `site` writes and keeps, or the findings that say why it cannot be added. */
function planOf (site: Site, templatesRoot: string): Plan | Finding[] {
  const config = CONFIGS.find((name) => site.has(name))
  if (config === undefined) return [problem(USUAL_CONFIG, words.initDesktopNoConfig)]
  const lang = /\.m?ts$/.test(config) ? 'ts' : 'js'
  const folder = join(templatesRoot, templateFolder(site.framework, lang), SHELL_FOLDER)
  let fragment: unknown
  let names: string[]
  try {
    fragment = JSON.parse(readFileSync(join(folder, PACKAGE_FILE), 'utf8'))
    names = readdirSync(folder).filter((name) => name !== PACKAGE_FILE).sort()
  } catch {
    return [problem(words.PROJECT_FILE, words.initDesktopNoShell(FRAMEWORK_NAMES[site.framework] ?? site.framework))]
  }
  if (!isFields(fragment) || typeof fragment['main'] !== 'string') return [problem(words.PROJECT_FILE, words.initDesktopNoShell(FRAMEWORK_NAMES[site.framework] ?? site.framework))]
  const writes: Plan['writes'] = []
  const keptFiles: string[] = []
  for (const name of names) {
    if (site.has(name)) {
      keptFiles.push(name)
      continue
    }
    const text = readFileSync(join(folder, name), 'utf8')
    // The settings import the template's configuration by its name: the project's own may end otherwise.
    writes.push({ to: name, text: name.startsWith(SETTINGS) ? text.replace(`'./vite.config.${lang}'`, `'./${config}'`) : text })
  }
  const { template: wanted, named } = withName(fragment, site.pkg, site.folder)
  const merged = mergePackage(site.pkg, wanted, {})
  const manager = packageManagerOf(merged.pkg, site.files)
  const block: Block = { main: fragment['main'], page: BUILT_PAGE, build: runScript(manager, BUILD_SCRIPT), start: runScript(manager, DEV_SCRIPT) }
  const projectText = `${JSON.stringify({ ...site.raw, electron: block }, null, indentOf(site.rawText))}\n`
  const refused = parseProjectText(projectText).findings.filter((finding) => finding.level === 'problem')
  if (refused.length > 0) return refused
  const ownMain = site.pkg['main']
  return {
    framework: site.framework,
    writes,
    keptFiles,
    packageText: `${JSON.stringify(merged.pkg, null, indentOf(site.packageText))}\n`,
    added: merged.added,
    kept: merged.kept,
    ...(named === undefined ? {} : { named }),
    ...(merged.kept.includes('main') && typeof ownMain === 'string' ? { ownMain } : {}),
    block,
    projectText,
    // A project that names its own out folder ignores it itself.
    ignored: site.ignore === undefined || site.raw['out'] !== undefined ? [] : unignored(site.ignore, [DEFAULTS.electronOut]),
    manager
  }
}

/** What the plan does, a line for each thing, as done or as `--dry-run` names it. */
function say (plan: Plan, dry: boolean, io: Io): void {
  if (plan.writes.length > 0) io.out(words.initDesktopWrote(plan.writes.map((file) => file.to), dry))
  if (plan.keptFiles.length > 0) io.out(words.initDesktopFilesKept(plan.keptFiles, dry))
  if (plan.added.length > 0) io.out(words.initDesktopPackage(plan.added, dry))
  if (plan.kept.length > 0) io.out(words.initDesktopPackageKept(plan.kept, dry))
  if (plan.named !== undefined) io.out(words.initNamed(plan.named.name, plan.named.fromFolder, dry))
  if (plan.ownMain !== undefined) io.out(words.initDesktopMainKept(plan.ownMain, plan.block.main))
  io.out(words.initDesktopBlock(plan.block, dry))
  if (plan.ignored.length > 0) io.out(words.initDesktopIgnored(plan.ignored, dry))
}

/** The project in `root` as it is on disk: a Web3site of `framework`. */
function siteOf (root: string, framework: string, pkg: Fields, raw: Fields): Site {
  const read = (file: string): string | undefined => (existsSync(join(root, file)) ? readFileSync(join(root, file), 'utf8') : undefined)
  return { framework, folder: basename(root), pkg, raw, rawText: read(words.PROJECT_FILE) ?? '', packageText: read(PACKAGE_FILE), ignore: read(IGNORE_FILE), files: listProject(root), has: (path) => existsSync(join(root, path)) }
}

/** The framework a project's `orivon.json` names, else the one its folder shows: for a Vite project the library it is built around. */
function frameworkIn (raw: Fields, pkg: Fields, files: readonly string[]): string {
  if (typeof raw['framework'] === 'string') return raw['framework']
  const row = detect(files, pkg)
  if (row === 'unknown') return words.initOwnBuild
  return row.id === 'vite' ? LIBRARIES.find((library) => hasDependency(pkg, library)) ?? row.name : row.id === NEXT ? NEXT : row.name
}

/** Adds the shell to the Web3site in `root`, or names with `dry` what that would do; the exit code, and the package manager the project uses. */
function addShell (root: string, io: Io, templatesRoot: string, dry: boolean): { code: number, manager?: PackageManager } {
  const text = readFileSync(join(root, words.PROJECT_FILE), 'utf8')
  const unread = parseProjectText(text).findings.filter((finding) => finding.level === 'problem')
  if (unread.length > 0) return { code: stop(io, unread) }
  const raw = JSON.parse(text) as Fields
  if (raw['electron'] !== undefined) {
    io.out(words.initDesktopAlready)
    return { code: 0 }
  }
  if (raw['build'] !== undefined || raw['start'] !== undefined) return { code: stop(io, [problem(words.PROJECT_FILE, words.initDesktopOwnCommands)]) }
  const read = readPackage(root)
  if ('reason' in read) return { code: stop(io, [problem(PACKAGE_FILE, read.missing ? words.initDesktopNoPackage : words.initPackageUnreadable(read.reason))]) }
  const framework = frameworkIn(raw, read.pkg, listProject(root))
  if (framework === NEXT) return { code: stop(io, [problem(words.PROJECT_FILE, words.initDesktopNoNext)]) }
  if (!LIBRARIES.includes(framework)) return { code: stop(io, [problem(words.PROJECT_FILE, words.initDesktopNotVite(framework))]) }
  const plan = planOf(siteOf(root, framework, read.pkg, raw), templatesRoot)
  if (Array.isArray(plan)) return { code: stop(io, plan) }
  io.out(words.initDesktopAdding(FRAMEWORK_NAMES[framework] as string, dry))
  say(plan, dry, io)
  // A Web3site written before the visitor page took its title and pictures from orivon.json gets them now.
  if (dry) {
    inviteProject(root, io, true)
    return { code: 0, manager: plan.manager }
  }
  try {
    for (const file of plan.writes) writeFileSync(join(root, file.to), file.text, { flag: 'wx' })
    writeFileSync(join(root, PACKAGE_FILE), plan.packageText)
    writeFileSync(join(root, words.PROJECT_FILE), plan.projectText)
    ignoreFolders(root, plan.ignored)
    inviteProject(root, io)
  } catch (error) {
    return { code: stop(io, [problem(root, words.initCannotWrite((error as Error).message))]) }
  }
  return { code: 0, manager: plan.manager }
}

/** `--dry-run` in a folder that holds no project: the files of the template in `folder`, and the shell over them, named and not written. */
function dryNew (root: string, io: Io, own: Fields | undefined, files: readonly string[], choice: Readonly<Record<string, string>>, templatesRoot: string): number {
  const framework = choice['framework'] as string
  const folder = join(templatesRoot, templateFolder(framework, choice['lang'] as string))
  const { paths, clashes } = templatePlan(root, folder)
  if (clashes.length > 0) return stop(io, clashes.map((path) => problem(path, words.initScaffoldClash)))
  const template = (file: string): string => readFileSync(join(folder, paths.find(({ to }) => to === file)?.from ?? file), 'utf8')
  const templatePackage: unknown = JSON.parse(template(PACKAGE_FILE))
  const { template: wanted, named } = withName(isFields(templatePackage) ? templatePackage : {}, own, basename(root))
  const merged = mergePackage(own, wanted, { 'orivon-sdk': SDK_VERSION })
  const ownIgnore = existsSync(join(root, IGNORE_FILE)) ? readFileSync(join(root, IGNORE_FILE), 'utf8') : undefined
  const written = paths.map(({ to }) => to).filter((to) => (to !== PACKAGE_FILE || own === undefined) && (to !== IGNORE_FILE || ownIgnore === undefined)).sort()
  const rawText = template(words.PROJECT_FILE)
  const site: Site = {
    framework,
    folder: basename(root),
    pkg: merged.pkg,
    raw: JSON.parse(rawText) as Fields,
    rawText,
    packageText: own === undefined ? undefined : readFileSync(join(root, PACKAGE_FILE), 'utf8'),
    ignore: `${ownIgnore ?? ''}\n${template(IGNORE_FILE)}`,
    files,
    has: (path) => written.includes(path) || existsSync(join(root, path))
  }
  const plan = planOf(site, templatesRoot)
  if (Array.isArray(plan)) return stop(io, plan)
  io.out(words.initDesktopDryNew(FRAMEWORK_NAMES[framework] as string, LANG_NAMES[choice['lang'] as string] as string))
  io.out(words.initDesktopWrote(written, true))
  if (merged.added.length > 0) io.out(words.initDesktopPackage(merged.added, true))
  if (named !== undefined) io.out(words.initNamed(named.name, named.fromFolder, true))
  say(plan, true, io)
  io.out(words.initVisitorInvite(['title', 'description', 'icon', 'background'], INVITE_FOLDER, true))
  io.out(words.initDesktopInstall(installLine(plan.manager)))
  return 0
}

/** `init --desktop` in a folder that holds no project: the template the flags or the answers choose, the shell, one install. */
async function newProject (parsed: Parsed, io: Io, own: Fields | undefined, files: readonly string[], templatesRoot: string, dry: boolean): Promise<number> {
  const choice = await choose(parsed, io, templatesRoot)
  if (typeof choice === 'number') return choice
  // A person at a terminal may have answered Next.js, which no flag named.
  if (!LIBRARIES.includes(choice['framework'] as string)) return usage(io, words.initDesktopNoNext)
  if (dry) return dryNew(io.cwd, io, own, files, choice, templatesRoot)
  let manager: PackageManager | undefined
  const code = await scaffold({ ...parsed, values: { ...parsed.values, ...choice } }, io, own, files, templatesRoot, () => {
    const added = addShell(io.cwd, io, templatesRoot, false)
    manager = added.manager
    return added.code
  })
  if (code === 0 && manager !== undefined) for (const line of words.initDesktopNext(undefined, manager)) io.out(line)
  return code
}

/** `init --desktop`, and `init --dry-run`, which goes with it alone; `templatesRoot` holds the framework templates and their shells. */
export async function initDesktop (parsed: Parsed, io: Io, templatesRoot: string): Promise<number> {
  const dry = parsed.switches.has('dry-run')
  if (!parsed.switches.has('desktop')) return usage(io, words.initDryRunAlone)
  if (parsed.values['template'] !== undefined || parsed.positional.length > 0) return usage(io, words.initDesktopHere)
  const flag = Object.keys(parsed.values).find((one) => !CHOICE_FLAGS.includes(one))
  if (flag !== undefined) return usage(io, words.initDesktopFlag(flag))
  if (parsed.values['framework'] === NEXT) return usage(io, words.initDesktopNoNext)
  const root = io.cwd
  const chosen = CHOICE_FLAGS.find((one) => parsed.values[one] !== undefined)
  if (existsSync(join(root, words.PROJECT_FILE))) {
    if (chosen !== undefined) return usage(io, words.initChoiceNotNew(chosen, words.initDesktopWeb3site))
    const added = addShell(root, io, templatesRoot, dry)
    if (added.code === 0 && !dry && added.manager !== undefined) for (const line of words.initDesktopNext(installLine(added.manager), added.manager)) io.out(line)
    return added.code
  }
  const read = readPackage(root)
  if ('reason' in read && !read.missing) return stop(io, [problem(PACKAGE_FILE, words.initPackageUnreadable(read.reason))])
  const own = 'pkg' in read ? read.pkg : undefined
  const files = listProject(root)
  if (own !== undefined && isElectronApp(own)) return stop(io, [problem(PACKAGE_FILE, words.initDesktopIsElectron)])
  if (detect(files, own ?? {}) === 'unknown' && !hasScript(own, 'build')) return newProject(parsed, io, own, files, templatesRoot, dry)
  // A project that is no Web3site yet: what `init` writes for it first is the project file the shell is laid over.
  const framework = frameworkIn({}, own ?? {}, files)
  if (framework === NEXT) return stop(io, [problem(PACKAGE_FILE, words.initDesktopNoNext)])
  if (!LIBRARIES.includes(framework)) return stop(io, [problem(PACKAGE_FILE, words.initDesktopNotVite(framework))])
  if (dry) return stop(io, [problem(words.PROJECT_FILE, words.initDesktopNotYet)])
  const made = await initInPlace({ ...parsed, switches: new Set([...parsed.switches].filter((one) => one !== 'desktop')) }, io, templatesRoot)
  if (made !== 0 || !existsSync(join(root, words.PROJECT_FILE))) return made
  const added = addShell(root, io, templatesRoot, false)
  if (added.code === 0 && added.manager !== undefined) for (const line of words.initDesktopNext(installLine(added.manager), added.manager)) io.out(line)
  return added.code
}
