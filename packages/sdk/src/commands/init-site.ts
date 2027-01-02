// `orivon-sdk init` with no folder and no template, in the folder it runs in. It decides in this order: an `orivon.json` that is
// there stops it; an Electron app gets `orivon.json` with the `electron` block and touches no file of the app
// (`init-electron.ts`), and a flag that chooses a new project or answers a question of a site is refused there by name; the root
// of a workspace that is no project it knows, one of whose packages is an Electron app, is told which folder to run it in
// (`init-workspace.ts`), and writes nothing; a framework it knows gets `orivon.json` naming it, with what makes the framework
// write a static site, one sentence about addresses and the framework's routing caveat; a folder of pages gets `"framework":
// "html"`; a project with a build of its own it does not know is asked how it builds; anything else is a new project, written
// from a framework template (`init-scaffold.ts`). A framework the SDK builds itself (Vite, and React, Vue and Svelte on it, and
// Next.js) gets `"framework"` alone, and one built by its commands gets its `build` and `start` beside it; a Next.js project that
// lacks a setting the SDK's build needs is told so in one line, and `build` names each. Each gets what the visitor page shows of it
// (`init-visitor.ts`). It edits no file the framework owns: what it writes is new, and the only lines it changes in an existing file are
// those of the out folder and of `.orivon/` in `.gitignore`.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import type { Parsed } from '../args.ts'
import { nextSettingsMissing } from '../adapters/next-check.ts'
import { VISITOR_FOLDER, visitorFolderTaken, visitorSettingsOf, visitorTags, writeVisitorFiles } from '../bundle/visitor.ts'
import { picturesOf } from '../bundle/visitor-pictures.ts'
import { detect, detectedBy, hasDependency } from '../framework-detect.ts'
import { isFields, problem } from '../findings.ts'
import type { Fields } from '../findings.ts'
import type { Framework } from '../frameworks.ts'
import type { Io } from '../main.ts'
import { pluginPages } from '../plugins/installed.ts'
import { DEFAULT_SETTINGS, loadProject, makingOf, parseProjectText } from '../project.ts'
import { listProject } from '../project-files.ts'
import { STATE_FOLDER } from '../project-settings.ts'
import { USUAL_BUILD, USUAL_DEV, runInstalled, runScript, scriptRunning } from '../project-scripts.ts'
import type { PackageManager } from '../project-scripts.ts'
import { ASKS } from '../scaffold.ts'
import { MANIFEST_PATH } from '../site.ts'
import { factsOf, fillRow, manifestTextOf, outFolderFor, projectTextOf, startPortFor } from '../site-project.ts'
import type { Plan } from '../site-project.ts'
import * as words from '../words.ts'
import type { OwnScript } from '../words.ts'
import { initLinux } from './init-linux.ts'
import { electronMainOf } from './init-electron-files.ts'
import { initElectron, isElectronApp } from './init-electron.ts'
import { initPlugin } from './init-plugin.ts'
import { initServer, nodeServerOf } from './init-server.ts'
import { initTerminal } from './init-terminal.ts'
import { inviteProject } from './init-visitor.ts'
import { ignoreFolders } from './init-ignore.ts'
import { CHOICE_FLAGS, scaffold } from './init-scaffold.ts'
import { electronPackagesOf, managerOf } from './init-workspace.ts'

/** The flags `init` takes in a project, each the answer to one question asked when a framework is not recognised. */
export const SITE_FLAGS: readonly string[] = ['build', 'output', 'dev', 'dev-url']
const IN_PLACE_FLAGS: readonly string[] = [...CHOICE_FLAGS, ...SITE_FLAGS, 'port', 'kind']
/** The library a Vite project is built around, by its dependency, which `orivon.json` names in the place of the Vite row. */
const VITE_LIBRARIES = ['react', 'vue', 'svelte'] as const

const PACKAGE_FILE = 'package.json'
const INDEX_PAGE = 'index.html'
/** The name `orivon.json` gives a folder of pages. */
const PAGES = 'html'

/** The parsed package.json of the project at `root`, or why it is not one. */
export function readPackage (root: string): { pkg: Fields } | { reason: string, missing: boolean } {
  let text: string
  try {
    text = readFileSync(join(root, PACKAGE_FILE), 'utf8')
  } catch (error) {
    return { reason: (error as Error).message, missing: (error as NodeJS.ErrnoException).code === 'ENOENT' }
  }
  try {
    const parsed: unknown = JSON.parse(text)
    return isFields(parsed) ? { pkg: parsed } : { reason: 'it holds no JSON object', missing: false }
  } catch (error) {
    return { reason: (error as Error).message, missing: false }
  }
}

/** angular.json as an object, when the project has one that reads. */
function angularOf (root: string, files: readonly string[]): Fields | undefined {
  if (!files.includes('angular.json')) return undefined
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(root, 'angular.json'), 'utf8'))
    return isFields(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

const hasScript = (pkg: Fields, name: string): boolean => isFields(pkg['scripts']) && typeof pkg['scripts'][name] === 'string'

/**
 * The value of the flag `flag`, else what the person types at the question (an empty line takes `fallback`; one asked for
 * and left empty is asked again), else `fallback`. Undefined when the input ends at a terminal, after the finding that says so.
 */
async function answer (flag: string, label: string, fallback: string, required: boolean, parsed: Parsed, io: Io): Promise<string | undefined> {
  const given = parsed.values[flag]
  if (given !== undefined) return given.trim()
  if (io.ask === undefined || parsed.switches.has('yes')) return fallback
  for (let asked = 0; asked < (io.scripted === true ? 1 : ASKS); asked += 1) {
    const line = await io.ask(words.initPrompt(label, fallback))
    if (line === undefined && io.scripted === true) return fallback
    if (line === undefined) {
      io.out(words.findingLine(problem(flag, words.initNoAnswer(flag))))
      return undefined
    }
    const value = line.trim() === '' ? fallback : line.trim()
    if (value !== '' || !required) return value
  }
  return fallback
}

/** What the answers and the flags say for a project whose framework is not recognised; a number is the exit code, after what it printed. */
async function askPlan (parsed: Parsed, pkg: Fields, manager: PackageManager, io: Io): Promise<Plan | number> {
  const command = await answer('build', words.initAskBuild, hasScript(pkg, 'build') ? runScript(manager, 'build') : '', true, parsed, io)
  const output = command === undefined ? undefined : await answer('output', words.initAskOutput, '', true, parsed, io)
  const dev = output === undefined ? undefined : await answer('dev', words.initAskDev, '', false, parsed, io)
  const url = dev === undefined ? undefined : dev === '' && parsed.values['dev-url'] === undefined ? '' : await answer('dev-url', words.initAskDevUrl, '', dev !== '', parsed, io)
  if (command === undefined || output === undefined || dev === undefined || url === undefined) return 1
  const missing = [...(command === '' ? ['--build'] : []), ...(output === '' ? ['--output'] : [])]
  if (missing.length > 0) return usage(io, words.initNeedsAnswers(missing))
  if ((dev === '') !== (url === '')) return usage(io, words.initDevPair)
  return { build: { command, output }, ...(dev === '' ? {} : { start: { command: dev, url } }) }
}

/** What the project runs for the command a row gives: a flag's value, else the project's script that runs `command` through its package manager, else `command`. */
function commandFor (flag: string | undefined, command: string, usual: readonly string[], project: { pkg: Fields, manager: PackageManager }): { command: string, script?: OwnScript } {
  if (flag !== undefined) return { command: flag }
  const name = scriptRunning(project.pkg, command, usual)
  return name === undefined ? { command } : { command: runScript(project.manager, name), script: { name, runs: command } }
}

/** What `init` says of a framework's row after the commands: what writes its static site, one sentence about addresses (a site of plain files has its own), the routing caveat, what makes its builds print one `Bundle` line when they do not, and that the row is not confirmed when it is not. */
function advice (row: Framework): string[] {
  return [
    ...(row.staticSite === undefined ? [] : [words.initStaticLine(row.staticSite)]),
    words.initAddressesLine(row.build === undefined ? row.underPath : words.ADDRESSES_FROM_ROOT),
    words.initRoutingLine(row.routing),
    ...(row.repeatable === undefined ? [] : [words.initRepeatableLine(row.repeatable)]),
    ...(row.confirmed ? [] : [words.initUnconfirmed(row.name)])
  ]
}

/** Whether `build` and `start` make a project of `framework` through an adapter, not through commands: what `makingOf` says of a project that writes the framework and nothing else. */
function builtByAdapter (framework: string, root: string, pkg: Fields): boolean {
  const settings = { ...DEFAULT_SETTINGS, framework }
  const maker = makingOf({ dir: root, file: null, settings, manifestSource: {}, packageJson: pkg, stateDir: join(root, STATE_FOLDER), outDir: join(root, settings.out) })?.maker
  return maker !== undefined && maker !== 'command'
}

/** The one line about the settings a project `build` makes through its own Next.js still lacks, which `build` names each of; none for any other project, and for one that lacks none. */
async function nextMissingLine (root: string): Promise<string[]> {
  const { project } = loadProject(root)
  if (project === undefined || makingOf(project)?.maker !== 'next') return []
  const missing = await nextSettingsMissing(project)
  return missing.length === 0 ? [] : [words.initNextMissing(missing.length, [...new Set(missing.map((finding) => finding.file.replace(/:\d+$/, '')))])]
}

/**
 * What a row of the table says, with the flags laid over it; a number is the exit code, after what it printed. A framework the
 * SDK builds itself is written alone, unless a flag says how the project builds or serves: a written `build` hands the project to
 * its own commands, and a project built by them gets no shim for its Node imports.
 */
function rowPlan (row: Framework, parsed: Parsed, files: readonly string[], facts: { project: string, entry: string }, project: { pkg: Fields, manager: PackageManager, root: string }, io: Io): Plan | number {
  const dev = parsed.values['dev'] !== undefined || row.dev !== undefined ? commandFor(parsed.values['dev'], fillRow(row.dev?.command ?? '', facts), USUAL_DEV, project) : undefined
  const url = parsed.values['dev-url'] ?? row.dev?.url
  if ((dev === undefined) !== (url === undefined)) return usage(io, words.initDevPair)
  const served = dev === undefined || url === undefined ? {} : { start: { command: dev.command, url } }
  if (row.build === undefined) {
    // Pages at the root are taken as they are; pages in a folder are a site that is files already, with its manifest there.
    const site = files.includes(INDEX_PAGE) ? undefined : row.site?.find((folder) => files.includes(`${folder}/index.html`))
    return { framework: PAGES, ...(site === undefined ? {} : { site }), ...served }
  }
  const framework = frameworkName(row, project.pkg)
  if (!SITE_FLAGS.some((flag) => parsed.values[flag] !== undefined) && builtByAdapter(framework, project.root, project.pkg)) return { framework }
  const build = commandFor(parsed.values['build'], fillRow(row.build.command, facts), USUAL_BUILD, project)
  const scripts = { ...(build.script === undefined ? {} : { build: build.script }), ...(dev?.script === undefined ? {} : { start: dev.script }) }
  return { framework, build: { command: build.command, output: parsed.values['output'] ?? fillRow(row.build.output, facts) }, ...served, ...(Object.keys(scripts).length === 0 ? {} : { scripts }) }
}

/** The name `orivon.json` gives the framework of `row`: for Vite the library the project is built around when it is one of three. */
const frameworkName = (row: Framework, pkg: Fields): string => (row.id === 'vite' ? VITE_LIBRARIES.find((library) => hasDependency(pkg, library)) : undefined) ?? row.id

/**
 * What `init` does with an Electron app (`init-electron.ts`): the exit code, or undefined for a project that is not one. Its block is
 * read from the app's own files, so a flag that chooses a new project or answers a question of a site is refused by name.
 */
function electronApp (parsed: Parsed, root: string, pkg: Fields, files: readonly string[], io: Io): Promise<number> | number | undefined {
  // The packages of a workspace come first: `initInPlace` names the ones that are Electron apps.
  if (!isElectronApp(pkg) && (electronMainOf(root, pkg) === undefined || electronPackagesOf(root, pkg).length > 0)) return undefined
  const chosen = CHOICE_FLAGS.find((one) => parsed.values[one] !== undefined)
  if (chosen !== undefined) return usage(io, words.initChoiceNotNew(chosen, words.initElectronApp))
  const asked = SITE_FLAGS.find((one) => parsed.values[one] !== undefined)
  if (asked !== undefined) return usage(io, words.initElectronFlag(asked))
  return initElectron(root, pkg, files, io)
}

/** Says that init will not overwrite `file`; the exit code. */
function exists (io: Io, file: string): number {
  io.out(words.findingLine(problem(file, words.initFileExists)))
  return 1
}

function usage (io: Io, message: string): number {
  io.err(words.usageError(message))
  return 2
}

/** A folder of no framework that a plugin takes, such as one holding a .jar: that plugin starts it. */
async function pluginStart (parsed: Parsed, io: Io): Promise<number | undefined> {
  const read = readPackage(io.cwd)
  if ('reason' in read && !read.missing) return undefined
  const pkg = 'pkg' in read ? read.pkg : {}
  const files = listProject(io.cwd)
  // The script a plugin's own start wrote is no build of the project's: a second run asks again.
  const ownBuild = hasScript(pkg, 'build') && (pkg['scripts'] as Fields)['build'] !== 'orivon-sdk build'
  if (isElectronApp(pkg) || detect(files, pkg) !== 'unknown' || ownBuild) return undefined
  return await initPlugin(parsed, io.cwd, files, io)
}

/** The installed plugin that runs the project at `root` itself, as `build` finds it where there is no `orivon.json`. */
const runnerOf = (root: string, pkg: Fields): string | undefined =>
  pluginPages({ dir: root, packageJson: pkg, settings: DEFAULT_SETTINGS, stateDir: join(root, STATE_FOLDER) }, { written: false, found: () => true })?.name

/** A project an installed plugin runs as it is: that is said, and nothing is written. An Electron app is started as one, and a flag asks for a start of another kind. */
function asItIs (parsed: Parsed, io: Io): number | undefined {
  const root = io.cwd
  const read = readPackage(root)
  if ('reason' in read || Object.keys(parsed.values).length > 0 || isElectronApp(read.pkg)) return undefined
  const plugin = runnerOf(root, read.pkg)
  const files = plugin === undefined ? [] : listProject(root)
  if (plugin === undefined || electronMainOf(root, read.pkg) !== undefined) return undefined
  for (const line of words.initRunsAsItIs(plugin, runInstalled(managerOf(root, read.pkg, files)))) io.out(line)
  return 0
}

/** `init` with no template and no folder, in `io.cwd`; `templatesRoot` holds the framework templates a new project is written from. */
export async function initInPlace (parsed: Parsed, io: Io, templatesRoot: string): Promise<number> {
  const ready = existsSync(join(io.cwd, words.PROJECT_FILE)) ? undefined : asItIs(parsed, io)
  if (ready !== undefined) return ready
  const linux = await initLinux(parsed, io)
  if (linux !== undefined) return linux
  if (!existsSync(join(io.cwd, words.PROJECT_FILE))) {
    const started = await pluginStart(parsed, io)
    if (started !== undefined) return started
  }
  const flag = Object.keys(parsed.values).find((one) => !IN_PLACE_FLAGS.includes(one))
  if (flag !== undefined) return usage(io, words.initSiteFlagUnknown(flag))
  const root = io.cwd
  if (existsSync(join(root, words.PROJECT_FILE))) return exists(io, words.PROJECT_FILE)
  const read = readPackage(root)
  if ('reason' in read && !read.missing) {
    io.out(words.findingLine(problem(PACKAGE_FILE, words.initPackageUnreadable(read.reason))))
    return 1
  }
  const own = 'pkg' in read ? read.pkg : undefined
  const pkg = own ?? {}
  const files = listProject(root)
  const electron = electronApp(parsed, root, pkg, files, io)
  if (electron !== undefined) return electron
  const found = detect(files, pkg)
  // The root of a workspace is where a porter who cloned the app stands: the app is one of its packages.
  const apps = found === 'unknown' && !IN_PLACE_FLAGS.some((one) => parsed.values[one] !== undefined) ? electronPackagesOf(root, own) : []
  if (apps.length > 0) {
    io.out(words.findingLine(problem(PACKAGE_FILE, apps.length === 1 ? words.initWorkspaceApp(apps[0] as string) : words.initWorkspaceApps(apps))))
    return 1
  }
  // A project that says how it builds is not plain HTML, whatever its folders hold.
  const row = found !== 'unknown' && found.build === undefined && (parsed.values['build'] !== undefined || parsed.values['output'] !== undefined) ? 'unknown' : found
  const builds = SITE_FLAGS.some((one) => parsed.values[one] !== undefined) || hasScript(pkg, 'build')
  // `--kind` says what the project is, whatever build of its own it has.
  if (row === 'unknown' && (!builds || parsed.values['kind'] !== undefined)) {
    const question = { answer: (name: string, label: string, fallback: string) => answer(name, label, fallback, true, parsed, io) }
    const run = initTerminal(root, pkg, parsed, io, question) ?? (builds ? undefined : initServer(root, pkg, parsed, io, question, runnerOf(root, pkg)))
    if (run !== undefined) return run
  }
  if (parsed.values['port'] !== undefined) return usage(io, words.initPortNotHere)
  if (parsed.values['kind'] !== undefined) return usage(io, words.initKindNotHere)
  if (row === 'unknown' && !builds) return scaffold(parsed, io, own, files, templatesRoot)
  const chosen = CHOICE_FLAGS.find((one) => parsed.values[one] !== undefined)
  if (chosen !== undefined) return usage(io, words.initChoiceNotNew(chosen, row === 'unknown' ? words.initOwnBuild : row.name))
  const facts = factsOf(files, pkg, basename(root), angularOf(root, files))
  const manager = managerOf(root, pkg, files)
  // The site is the pages or what the build writes, and may be the server beside them, which only the developer knows: both are said.
  const server = (row === 'unknown' || row.build === undefined) && !SITE_FLAGS.some((one) => parsed.values[one] !== undefined) ? nodeServerOf(root, pkg) : undefined
  if (row === 'unknown' && server !== undefined) io.out(words.initServerBuilds(server))
  const plan = row === 'unknown' ? await askPlan(parsed, pkg, manager, io) : rowPlan(row, parsed, files, facts, { pkg, manager, root }, io)
  if (typeof plan === 'number') return plan
  const text = projectTextOf(plan)
  const invalid = parseProjectText(text).findings
  if (invalid.length > 0) {
    for (const finding of invalid) io.out(words.findingLine(finding))
    return 1
  }
  const manifestFile = plan.build === undefined && plan.site !== undefined ? `${plan.site}/${MANIFEST_PATH}` : undefined
  if (manifestFile !== undefined && existsSync(join(root, manifestFile))) return exists(io, manifestFile)
  // A plain HTML site is not built, so its pages carry the visitor page only when its files are in the site folder.
  const gateFolder = row !== 'unknown' && row.id === 'plain' && plan.site !== undefined ? `${plan.site}/${VISITOR_FOLDER}` : undefined
  if (gateFolder !== undefined && visitorFolderTaken(join(root, plan.site as string))) {
    io.out(words.findingLine(problem(gateFolder, words.initVisitorTaken)))
    return 1
  }
  const invited: string[] = []
  let gate: ReturnType<typeof inviteProject>
  try {
    writeFileSync(join(root, words.PROJECT_FILE), text, { flag: 'wx' })
    if (manifestFile !== undefined) {
      mkdirSync(dirname(join(root, manifestFile)), { recursive: true })
      writeFileSync(join(root, manifestFile), manifestTextOf(pkg, basename(root), INDEX_PAGE), { flag: 'wx' })
    }
    gate = inviteProject(root, { ...io, out: (line) => invited.push(line) })
    if (gateFolder !== undefined) writeVisitorFiles(join(root, plan.site as string), picturesOf(root, gate ?? {}))
  } catch (error) {
    io.out(words.findingLine(problem(root, words.initCannotWrite((error as Error).message))))
    return 1
  }
  const lines = row === 'unknown' ? [words.initNoFramework] : [words.initDetected(row.name, detectedBy(row, files, pkg))]
  lines.push(words.initWroteSite([words.PROJECT_FILE, ...(manifestFile === undefined ? [] : [manifestFile])]), ...invited)
  if (plan.build !== undefined) lines.push(words.initBuildLine(plan.build.command, plan.build.output, plan.scripts?.build))
  if (plan.start !== undefined) lines.push(words.initDevLine(plan.start.command, plan.start.url, plan.scripts?.start), words.initDevServes(startPortFor(plan.start.url)))
  if (row !== 'unknown') lines.push(...advice(row))
  // A site is made when a build is written, and when the framework alone says an adapter makes it; pages as they are, or in a folder, are not.
  const made = plan.build !== undefined || (plan.site === undefined && plan.framework !== PAGES)
  const rootPages = !made && plan.site === undefined
  const ignored = rootPages ? [] : ignoreFolders(root, made ? [outFolderFor(plan.build?.output), STATE_FOLDER] : [STATE_FOLDER])
  if (ignored.length > 0) lines.push(words.initIgnored(ignored))
  if (gateFolder !== undefined) lines.push(words.initVisitorCopied(gateFolder), ...words.initVisitorTags(plan.site as string, visitorTags('', visitorSettingsOf({ mode: 'page', ...gate }, false))))
  lines.push(...await nextMissingLine(root))
  if (row !== 'unknown' && server !== undefined) lines.push(words.initServerBeside(server, [words.PROJECT_FILE, ...(manifestFile === undefined ? [] : [manifestFile]), ...(gateFolder === undefined ? [] : [`${gateFolder}/`])]))
  for (const line of [...lines, ...words.initNextSite(made || rootPages)]) io.out(line)
  return 0
}
