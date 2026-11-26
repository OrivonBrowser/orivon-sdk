// `orivon-sdk build`: the project's own build command run, the folder it wrote copied to `<out>/site`, that folder's pages
// fitted to the policy Orivon serves a site under and given the visitor page, the manifest written into it from its source
// and the folder declared as `hash` declares it, with `<out>/build.json` saying what it was built from. Each step that can refuse runs before the
// site folder of the last build is replaced, so a build that stops there leaves that folder and its record as they were.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'
import type { CommandSpec, Parsed } from '../args.ts'
import { RECORD_FILE, UNFINISHED_RECORD, digestOf, digestOfFiles, gateRecord, recordText } from '../bundle/build-record.ts'
import { readSource } from '../bundle/build-source.ts'
import type { Source } from '../bundle/build-source.ts'
import { prepareAndWrite } from '../bundle/prepare.ts'
import { fitTree } from '../bundle/tree.ts'
import type { FittedTree } from '../bundle/tree.ts'
import { visitorOptions, visitorTaken, writeVisitorFiles } from '../bundle/visitor.ts'
import { walkSite } from '../bundle/walk.ts'
import type { BundleFile } from '../bundle/walk.ts'
import { gateOf, loadConfig, siteNameOf } from '../config.ts'
import type { Build, Config, ResolvedGate } from '../config.ts'
import { hint, problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Io } from '../main.ts'
import { MANIFEST_PATH, fileName } from '../site.ts'
import { SDK_VERSION } from '../version.ts'
import * as words from '../words.ts'

export const spec: CommandSpec = { values: ['config'], switches: ['no-run'] }

/** The folder the next site folder is made in, beside the one it replaces. */
const STAGING = 'site.building'
const PAGE = /\.html?$/i

const show = (io: Io, found: readonly Finding[]): void => {
  for (const finding of found) io.out(words.findingLine(finding))
}

/** Runs `command` in `root` through the system shell, with the project's own `node_modules/.bin` first on the PATH and its output passed through; why it did not succeed, with the exit code to end in, or undefined when it did. */
function runCommand (command: string, root: string, env: NodeJS.ProcessEnv): { status: number, why: string } | undefined {
  const key = Object.keys(env).find((name) => name.toUpperCase() === 'PATH') ?? 'PATH'
  const path = [join(root, 'node_modules', '.bin'), env[key]].filter((part) => part !== undefined && part !== '').join(delimiter)
  const ran = spawnSync(command, { cwd: root, env: { ...env, [key]: path }, shell: true, stdio: 'inherit' })
  if (ran.error !== undefined) return { status: 1, why: words.buildCommandNotStarted(command, ran.error.message) }
  if (ran.signal !== null) return { status: 1, why: words.buildCommandSignal(command, ran.signal) }
  return ran.status === 0 ? undefined : { status: ran.status ?? 1, why: words.buildCommandFailed(command, ran.status ?? 1) }
}

function isFolder (path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/** The files of the output folder as the bundle would hold them, or the findings that say why it cannot be copied: not a folder, what the walk refuses, or no entry page. */
function readOutput (root: string, output: string, entry: string, noRun: boolean): { files: BundleFile[], findings: Finding[] } {
  if (!isFolder(join(root, output))) return { files: [], findings: [problem(output, noRun ? words.buildNoOutputNoRun : words.buildNoOutput)] }
  const walked = walkSite(join(root, output))
  if (walked.problems.length > 0) return { files: [], findings: walked.problems.map((found) => problem(found.file === MANIFEST_PATH ? output : `${output}/${found.file}`, found.what)) }
  const named = fileName(entry)
  return walked.files.some((file) => file.relative === named) ? { files: walked.files, findings: [] } : { files: [], findings: [problem(output, words.buildNoEntry(entry))] }
}

/** `files` copied into a new folder `staging`, the bytes of each and never its mode or its time, but for the manifest the output may hold, which the source replaces. */
function stage (staging: string, files: readonly BundleFile[], source: Source): void {
  rmSync(staging, { recursive: true, force: true })
  for (const file of files) {
    if (file.relative === MANIFEST_PATH) continue
    mkdirSync(dirname(join(staging, file.relative)), { recursive: true })
    writeFileSync(join(staging, file.relative), readFileSync(file.absolute))
  }
  mkdirSync(dirname(join(staging, MANIFEST_PATH)), { recursive: true })
  writeFileSync(join(staging, MANIFEST_PATH), source.site)
}

/**
 * Why `build` may not put its site folder where something stands: no record says a build made what is there. `build` removes
 * that folder to replace it, so it removes only one a build made; the record stays from the first build on, finished or not.
 */
function siteNotBuilt (config: Config, root: string): Finding[] {
  const record = `${config.out}/${RECORD_FILE}`
  return existsSync(join(root, siteNameOf(config))) && !existsSync(join(root, record)) ? [problem(siteNameOf(config), words.buildSiteNotBuilt(record))] : []
}

/**
 * The site folder made in a folder beside it, its pages fitted and given the visitor page, and then put in place of the site
 * folder: the record is marked unfinished first, so a build that stops from here on leaves a folder that is known as a build's
 * and that no command reads. The visitor page's files are written after the pages are fitted, so they are never read as pages
 * of the site. Findings when it cannot be made.
 */
function install (config: Config, root: string, files: readonly BundleFile[], source: Source, gate: ResolvedGate): { fitted?: FittedTree, findings: Finding[] } {
  const staging = join(root, config.out, STAGING)
  try {
    stage(staging, files, source)
    const fitted = fitTree(staging, visitorOptions(gate))
    if (fitted.findings.some((found) => found.level === 'problem')) return { findings: fitted.findings }
    if (gate.mode !== 'off' && fitted.pages.length > 0) writeVisitorFiles(staging)
    writeFileSync(join(root, config.out, RECORD_FILE), UNFINISHED_RECORD)
    rmSync(join(root, siteNameOf(config)), { recursive: true, force: true })
    renameSync(staging, join(root, siteNameOf(config)))
    return { fitted, findings: fitted.findings }
  } catch (error) {
    return { findings: [problem(config.out, words.cannotWrite(config.out, (error as Error).message))] }
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

/** What the pages fitting did, in a line that says that nothing moved when nothing did. */
function pagesLine (files: readonly BundleFile[], fitted: FittedTree): string {
  const pages = files.filter((file) => PAGE.test(file.relative)).length
  if (pages === 0) return words.buildNoPages
  if (fitted.pages.length === 0) return words.buildAllFit(pages)
  const written = (infix: string): number => fitted.files.filter((file) => file.includes(infix)).length
  return words.buildPrepared(fitted.pages.length, written('.inline.'), written('.handlers.'))
}

/** What the visitor page was placed on: with a mode other than off, every page that was rewritten took the tags, and a page left as written did not. Nothing for no page or the gate off. */
function visitorLine (gate: ResolvedGate, fitted: FittedTree): string[] {
  return gate.mode === 'off' || fitted.pages.length === 0 ? [] : [words.buildVisitor(fitted.pages.length, gate.mode)]
}

/** The record of this build; findings when it cannot be written. */
function writeRecord (config: Config, root: string, record: Parameters<typeof recordText>[0]): Finding[] {
  const file = `${config.out}/${RECORD_FILE}`
  try {
    writeFileSync(join(root, file), recordText(record))
    return []
  } catch (error) {
    return [problem(file, words.cannotWrite(file, (error as Error).message))]
  }
}

/** Everything after the command: copy, fit, declare, record. The exit code, and the lines it printed. */
async function assemble (parsed: Parsed, io: Io, config: Config, build: Build, root: string): Promise<number> {
  const read = readSource(root, config)
  const output = read.source === undefined ? undefined : readOutput(root, build.output, read.source.entry, parsed.switches.has('no-run'))
  if (read.source === undefined || output === undefined || read.findings.length + output.findings.length > 0) {
    show(io, [...read.findings, ...(output?.findings ?? [])])
    return 1
  }
  const { source } = read
  const gate = gateOf(config)
  const taken = gate.mode === 'off' ? [] : visitorTaken(build.output, output.files)
  if (taken.length > 0) {
    show(io, taken)
    return 1
  }
  const outputHash = digestOfFiles(output.files)
  const installed = install(config, root, output.files, source, gate)
  if (installed.fitted === undefined) {
    show(io, installed.findings)
    return 1
  }
  const prepared = await prepareAndWrite(io.cwd, parsed.values['config'])
  if (prepared.prepared === undefined) {
    show(io, prepared.findings)
    return 1
  }
  const { declaration } = prepared.prepared
  const replaced = output.files.some((file) => file.relative === MANIFEST_PATH)
  io.out(words.buildCopied(build.output, siteNameOf(config), output.files.length - (replaced ? 1 : 0)))
  if (replaced) show(io, [hint(`${build.output}/${MANIFEST_PATH}`, words.buildManifestReplaced(source.name))])
  io.out(pagesLine(output.files, installed.fitted))
  for (const line of visitorLine(gate, installed.fitted)) io.out(line)
  show(io, installed.findings)
  const written = writeRecord(config, root, { sdk: SDK_VERSION, manifest: digestOf(source.bytes), output: outputHash, gate: gateRecord(gate), site: declaration.bundleHash })
  show(io, written)
  if (written.length > 0) return 1
  io.out(words.hashLine(declaration.bundleHash, declaration.leaves, declaration.bytes))
  return 0
}

export async function run (parsed: Parsed, io: Io): Promise<number> {
  const loaded = loadConfig(io.cwd, parsed.values['config'])
  const { config, root } = loaded
  if (config === undefined) {
    show(io, loaded.findings)
    return 1
  }
  if (config.build === undefined) {
    io.out(words.buildNone(siteNameOf(config)))
    return 0
  }
  const standing = siteNotBuilt(config, root)
  if (standing.length > 0) {
    show(io, standing)
    return 1
  }
  if (!parsed.switches.has('no-run')) {
    io.out(words.buildRunning(config.build.command))
    const failed = runCommand(config.build.command, root, io.env)
    if (failed !== undefined) {
      show(io, [problem(loaded.file, failed.why)])
      return failed.status
    }
  }
  return assemble(parsed, io, config, config.build, root)
}
