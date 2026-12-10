// `orivon-sdk init` with no template, in a folder that already holds a project: it detects the framework, writes the project
// file and the manifest source, and prints what makes the framework write a static site, one sentence about addresses and the
// framework's routing caveat. It edits no file the framework owns: the two files are new, and the only line it adds to an existing
// file is the output folder in `.gitignore`.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import type { Parsed } from '../args.ts'
import { VISITOR_FOLDER, visitorFolderTaken, visitorTags, writeVisitorFiles } from '../bundle/visitor.ts'
import { parseConfig } from '../config.ts'
import { detect, detectedBy } from '../framework-detect.ts'
import { isFields, problem } from '../findings.ts'
import type { Fields } from '../findings.ts'
import type { Framework } from '../frameworks.ts'
import type { Io } from '../main.ts'
import { USUAL_BUILD, USUAL_DEV, packageManagerOf, runScript, scriptRunning } from '../project-scripts.ts'
import type { PackageManager } from '../project-scripts.ts'
import { ASKS } from '../scaffold.ts'
import { MANIFEST_PATH } from '../site.ts'
import { configTextOf, devPortFor, factsOf, fillRow, manifestTextOf, outFolderFor } from '../site-project.ts'
import type { Plan } from '../site-project.ts'
import * as words from '../words.ts'
import type { OwnScript } from '../words.ts'

/** The flags `init` takes in a project, each the answer to one question asked when a framework is not recognised. */
export const SITE_FLAGS: readonly string[] = ['build', 'output', 'dev', 'dev-url']

const MANIFEST_SOURCE = 'orivon.json'
const PACKAGE_FILE = 'package.json'
const INDEX_PAGE = 'index.html'
const SKIPPED_FOLDERS = ['node_modules']

/** The names in `root`, and the names inside each folder of it, as forward-slash paths: enough to tell a framework by its config files and a site by its index page. */
export function listProject (root: string): string[] {
  const found: string[] = []
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      found.push(entry.name)
    } else if (!entry.name.startsWith('.') && !SKIPPED_FOLDERS.includes(entry.name)) {
      for (const inner of readdirSync(join(root, entry.name), { withFileTypes: true })) if (!inner.isDirectory()) found.push(`${entry.name}/${inner.name}`)
    }
  }
  return found.sort()
}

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
  return { build: { command, output }, ...(dev === '' ? {} : { dev: { command: dev, url } }) }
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

/** What a row of the table says, with the flags laid over it; a number is the exit code, after what it printed. */
function rowPlan (row: Framework, parsed: Parsed, files: readonly string[], facts: { project: string, entry: string }, project: { pkg: Fields, manager: PackageManager }, io: Io): Plan | number {
  const dev = parsed.values['dev'] !== undefined || row.dev !== undefined ? commandFor(parsed.values['dev'], fillRow(row.dev?.command ?? '', facts), USUAL_DEV, project) : undefined
  const url = parsed.values['dev-url'] ?? row.dev?.url
  if ((dev === undefined) !== (url === undefined)) return usage(io, words.initDevPair)
  const served = dev === undefined || url === undefined ? {} : { dev: { command: dev.command, url } }
  if (row.build === undefined) {
    const site = row.site?.find((folder) => files.includes(`${folder}/index.html`))
    if (site !== undefined) return { site, ...served }
    io.out(words.findingLine(problem(INDEX_PAGE, words.initSiteAtRoot)))
    return 1
  }
  const build = commandFor(parsed.values['build'], fillRow(row.build.command, facts), USUAL_BUILD, project)
  const scripts = { ...(build.script === undefined ? {} : { build: build.script }), ...(dev?.script === undefined ? {} : { dev: dev.script }) }
  return { build: { command: build.command, output: parsed.values['output'] ?? fillRow(row.build.output, facts) }, ...served, ...(Object.keys(scripts).length === 0 ? {} : { scripts }) }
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

/** Adds `<out>/` to the project's .gitignore when it has one that does not name it; whether it did. */
function ignoreOut (root: string, out: string): boolean {
  const path = join(root, '.gitignore')
  if (!existsSync(path)) return false
  const text = readFileSync(path, 'utf8')
  const named = [out, `/${out}`, `${out}/`, `/${out}/`]
  if (text.split(/\r?\n/).some((line) => named.includes(line.trim()))) return false
  appendFileSync(path, `${text === '' || text.endsWith('\n') ? '' : '\n'}${out}/\n`)
  return true
}

/** `init` with no template and no folder, in `io.cwd`; `known` are the templates, for the sentence that says what init needs when nothing is here. */
export async function initInPlace (parsed: Parsed, io: Io, known: readonly string[]): Promise<number> {
  const flag = Object.keys(parsed.values).find((one) => !SITE_FLAGS.includes(one))
  if (flag !== undefined) return usage(io, words.initSiteFlagUnknown(flag))
  const root = io.cwd
  const read = readPackage(root)
  if ('reason' in read) {
    if (read.missing) return usage(io, words.initNothingHere(known))
    io.out(words.findingLine(problem(PACKAGE_FILE, words.initPackageUnreadable(read.reason))))
    return 1
  }
  const { pkg } = read
  if (existsSync(join(root, words.CONFIG_FILE))) return exists(io, words.CONFIG_FILE)
  const files = listProject(root)
  const found = detect(files, pkg)
  // A project that says how it builds is not plain HTML, whatever its folders hold.
  const row = found !== 'unknown' && found.build === undefined && (parsed.values['build'] !== undefined || parsed.values['output'] !== undefined) ? 'unknown' : found
  const facts = factsOf(files, pkg, basename(root), angularOf(root, files))
  const manager = packageManagerOf(pkg, files)
  const plan = row === 'unknown' ? await askPlan(parsed, pkg, manager, io) : rowPlan(row, parsed, files, facts, { pkg, manager }, io)
  if (typeof plan === 'number') return plan
  const config = configTextOf(plan)
  const invalid = parseConfig(config).findings
  if (invalid.length > 0) {
    for (const finding of invalid) io.out(words.findingLine(finding))
    return 1
  }
  const manifestFile = plan.build === undefined ? `${plan.site as string}/${MANIFEST_PATH}` : MANIFEST_SOURCE
  if (existsSync(join(root, manifestFile))) return exists(io, manifestFile)
  // A plain HTML site is not built, so its pages carry the visitor page only when its files are in the site folder.
  const gateFolder = row !== 'unknown' && row.id === 'plain' && plan.site !== undefined ? `${plan.site}/${VISITOR_FOLDER}` : undefined
  if (gateFolder !== undefined && visitorFolderTaken(join(root, plan.site as string))) {
    io.out(words.findingLine(problem(gateFolder, words.initVisitorTaken)))
    return 1
  }
  try {
    mkdirSync(dirname(join(root, manifestFile)), { recursive: true })
    writeFileSync(join(root, words.CONFIG_FILE), config, { flag: 'wx' })
    writeFileSync(join(root, manifestFile), manifestTextOf(pkg, basename(root), INDEX_PAGE), { flag: 'wx' })
    if (gateFolder !== undefined) writeVisitorFiles(join(root, plan.site as string))
  } catch (error) {
    io.out(words.findingLine(problem(root, words.initCannotWrite((error as Error).message))))
    return 1
  }
  const lines = row === 'unknown' ? [words.initNoFramework] : [words.initDetected(row.name, detectedBy(row, files, pkg))]
  lines.push(words.initWroteSite([words.CONFIG_FILE, manifestFile]))
  if (plan.build !== undefined) lines.push(words.initBuildLine(plan.build.command, plan.build.output, plan.scripts?.build))
  if (plan.dev !== undefined) lines.push(words.initDevLine(plan.dev.command, plan.dev.url, plan.scripts?.dev), words.initDevServes(devPortFor(plan.dev.url)))
  if (row !== 'unknown') lines.push(...advice(row))
  const out = outFolderFor(plan.build?.output)
  if (ignoreOut(root, out)) lines.push(words.initIgnored(out))
  if (gateFolder !== undefined) lines.push(words.initVisitorCopied(gateFolder), ...words.initVisitorTags(plan.site as string, visitorTags('', { mode: 'page' })))
  for (const line of [...lines, ...words.initNextSite(plan.build !== undefined)]) io.out(line)
  return 0
}
