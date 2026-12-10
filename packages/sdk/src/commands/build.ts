// `orivon-sdk build`: the project's own build command run, the folder it wrote staged in `.orivon/`, that folder's pages fitted
// to the policy Orivon serves a site under and given the visitor page, the manifest composed from `orivon.json` written into it,
// the folder put in place as the out folder (`dist/`) and declared as `hash` declares it, with `.orivon/build.json` saying what it
// was built from. A framework whose own output is the out folder has it moved to `.orivon/raw` first. Each step that can refuse
// runs before the out folder of the last build is replaced, so a build that stops there leaves that folder and its record as they were.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { CommandSpec, Parsed } from '../args.ts'
import { RECORD_FILE, RECORD_PATH, digestOfFiles, gateRecord, outIsBuilt, outUnchanged, outputDigest, recordText, unfinishedRecord, writesOut } from '../bundle/build-record.ts'
import { sourceDigest, sourceOf } from '../bundle/build-source.ts'
import type { Source } from '../bundle/build-source.ts'
import { isInlineFile } from '../bundle/page.ts'
import { prepareAndWrite } from '../bundle/prepare.ts'
import { fitTree } from '../bundle/tree.ts'
import type { FittedTree } from '../bundle/tree.ts'
import { visitorOptions, visitorTaken, writeVisitorFiles } from '../bundle/visitor.ts'
import { walkSite } from '../bundle/walk.ts'
import type { BundleFile } from '../bundle/walk.ts'
import { commandEnv } from '../command-env.ts'
import { hint, problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Io } from '../main.ts'
import { detectionOf } from '../manifest/compose.ts'
import { gateOf, projectAt, siteOf } from '../project.ts'
import type { Build, Project, ResolvedGate } from '../project.ts'
import { STATE_FOLDER } from '../project-settings.ts'
import { MANIFEST_PATH, fileName } from '../site.ts'
import { SDK_VERSION } from '../version.ts'
import * as words from '../words.ts'

export const spec: CommandSpec = { values: ['config'], switches: ['no-run'] }

/** The folder the next out folder is made in, and the one a framework's output that is the out folder is moved to, both in `.orivon/`. */
const STAGING = 'staging'
const RAW = 'raw'
const PAGE = /\.html?$/i

const show = (io: Io, found: readonly Finding[]): void => {
  for (const finding of found) io.out(words.findingLine(finding))
}

/** Runs `command` in `root` through the system shell, with the project's own `node_modules/.bin` first on the PATH and its output passed through; why it did not succeed, with the exit code to end in, or undefined when it did. */
function runCommand (command: string, root: string, env: NodeJS.ProcessEnv): { status: number, why: string } | undefined {
  const ran = spawnSync(command, { cwd: root, env: commandEnv(root, env), shell: true, stdio: 'inherit' })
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

const isEmptyFolder = (path: string): boolean => !isFolder(path) || readdirSync(path).length === 0

/**
 * The folder the site is staged from: the build's output where it is, or, for an output that is the out folder itself, that output
 * moved to `.orivon/raw` (the last one moved, with `--no-run`, when the out folder is still the one the last build left). Findings
 * when there is none.
 */
function rawOf (project: Project, build: Build, noRun: boolean): { dir?: string, findings: Finding[] } {
  const output = join(project.dir, build.output)
  const none = { findings: [problem(build.output, noRun ? words.buildNoOutputNoRun : words.buildNoOutput)] }
  if (!writesOut(project, build)) return isFolder(output) ? { dir: output, findings: [] } : none
  const raw = join(project.stateDir, RAW)
  if (!isFolder(output) || outUnchanged(project)) return noRun && isFolder(raw) ? { dir: raw, findings: [] } : none
  try {
    mkdirSync(project.stateDir, { recursive: true })
    rmSync(raw, { recursive: true, force: true })
    renameSync(output, raw)
    return { dir: raw, findings: [] }
  } catch (error) {
    return { findings: [problem(`${STATE_FOLDER}/${RAW}`, words.cannotWrite(`${STATE_FOLDER}/${RAW}`, (error as Error).message))] }
  }
}

/** The files of the folder the site is staged from, as the bundle would hold them, or the findings that say why it cannot be: what the walk refuses, or no entry page. */
function readOutput (raw: string, output: string, entry: string): { files: BundleFile[], findings: Finding[] } {
  const walked = walkSite(raw)
  if (walked.problems.length > 0) return { files: [], findings: walked.problems.map((found) => problem(found.file === MANIFEST_PATH ? output : `${output}/${found.file}`, found.what)) }
  const named = fileName(entry)
  return walked.files.some((file) => file.relative === named) ? { files: walked.files, findings: [] } : { files: [], findings: [problem(output, words.buildNoEntry(entry))] }
}

/** `files` copied into a new folder `staging`, the bytes of each and never its mode or its time, but for the manifest the output may hold, which the composed one replaces. */
function stage (staging: string, files: readonly BundleFile[], source: Source): void {
  rmSync(staging, { recursive: true, force: true })
  for (const file of files) {
    if (file.relative === MANIFEST_PATH) continue
    mkdirSync(dirname(join(staging, file.relative)), { recursive: true })
    writeFileSync(join(staging, file.relative), readFileSync(file.absolute))
  }
  mkdirSync(dirname(join(staging, MANIFEST_PATH)), { recursive: true })
  writeFileSync(join(staging, MANIFEST_PATH), source.bytes)
}

/**
 * Why `build` may not put its out folder where something stands: a folder with files in it that no record says a build made, and
 * that is not the framework's own output. `build` removes that folder to replace it, so it removes only one a build made; the record
 * stays from the first build on, finished or not.
 */
function outNotBuilt (project: Project, build: Build): Finding[] {
  if (writesOut(project, build) || isEmptyFolder(project.outDir) || outIsBuilt(project)) return []
  return [problem(project.settings.out, words.buildSiteNotBuilt(RECORD_PATH))]
}

/**
 * The out folder made in `.orivon/staging`, its pages fitted and given the visitor page, and then put in place of the out folder:
 * the record is marked unfinished first, so a build that stops from here on leaves a folder that is known as a build's and that no
 * command reads. The visitor page's files are written after the pages are fitted, so they are never read as pages of the site.
 * Findings when it cannot be made.
 */
function install (project: Project, files: readonly BundleFile[], source: Source, gate: ResolvedGate): { fitted?: FittedTree, findings: Finding[] } {
  const staging = join(project.stateDir, STAGING)
  try {
    mkdirSync(project.stateDir, { recursive: true })
    stage(staging, files, source)
    const fitted = fitTree(staging, visitorOptions(gate))
    if (fitted.findings.some((found) => found.level === 'problem')) return { findings: fitted.findings }
    if (gate.mode !== 'off' && fitted.pages.length > 0) writeVisitorFiles(staging)
    writeFileSync(join(project.stateDir, RECORD_FILE), unfinishedRecord(project.settings.out))
    rmSync(project.outDir, { recursive: true, force: true })
    mkdirSync(dirname(project.outDir), { recursive: true })
    renameSync(staging, project.outDir)
    return { fitted, findings: fitted.findings }
  } catch (error) {
    return { findings: [problem(project.settings.out, words.cannotWrite(project.settings.out, (error as Error).message))] }
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

/** What the pages fitting did, in a line that says that nothing moved when nothing did. */
function pagesLine (files: readonly BundleFile[], fitted: FittedTree): string {
  const pages = files.filter((file) => PAGE.test(file.relative)).length
  if (pages === 0) return words.buildNoPages
  if (fitted.pages.length === 0) return words.buildAllFit(pages)
  return words.buildPrepared(fitted.pages.length, fitted.files.filter(isInlineFile).length, fitted.attributeFiles)
}

/** What the visitor page was placed on: with a mode other than off, every page that was rewritten took the tags, and a page left as written did not. Nothing for no page or the gate off. */
function visitorLine (gate: ResolvedGate, fitted: FittedTree): string[] {
  return gate.mode === 'off' || fitted.pages.length === 0 ? [] : [words.buildVisitor(fitted.pages.length, gate.mode)]
}

/** The record of this build; findings when it cannot be written. */
function writeRecord (project: Project, record: Parameters<typeof recordText>[0]): Finding[] {
  try {
    writeFileSync(join(project.stateDir, RECORD_FILE), recordText(record))
    return []
  } catch (error) {
    return [problem(RECORD_PATH, words.cannotWrite(RECORD_PATH, (error as Error).message))]
  }
}

/** Everything after the command: stage, fit, declare, record. The exit code, and the lines it printed. */
async function assemble (parsed: Parsed, io: Io, project: Project, build: Build): Promise<number> {
  const composed = sourceOf(project, await detectionOf(project))
  const raw = composed.source === undefined ? undefined : rawOf(project, build, parsed.switches.has('no-run'))
  const output = composed.source === undefined || raw?.dir === undefined ? undefined : readOutput(raw.dir, build.output, composed.source.entry)
  if (composed.source === undefined || raw?.dir === undefined || output === undefined || output.findings.length > 0) {
    show(io, [...composed.findings, ...(raw?.findings ?? []), ...(output?.findings ?? [])])
    return 1
  }
  const { source } = composed
  show(io, composed.findings)
  const gate = gateOf(project.settings)
  const taken = gate.mode === 'off' ? [] : visitorTaken(build.output, output.files)
  if (taken.length > 0) {
    show(io, taken)
    return 1
  }
  const outputHash = digestOfFiles(output.files)
  const installed = install(project, output.files, source, gate)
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
  io.out(words.buildCopied(build.output, project.settings.out, output.files.length - (replaced ? 1 : 0)))
  if (replaced) show(io, [hint(`${build.output}/${MANIFEST_PATH}`, words.buildManifestReplaced)])
  io.out(pagesLine(output.files, installed.fitted))
  for (const line of visitorLine(gate, installed.fitted)) io.out(line)
  show(io, installed.findings)
  const written = writeRecord(project, {
    sdk: SDK_VERSION,
    out: project.settings.out,
    manifest: sourceDigest(project),
    output: outputHash,
    gate: gateRecord(gate),
    site: declaration.bundleHash,
    written: outputDigest(project.outDir) ?? ''
  })
  show(io, written)
  if (written.length > 0) return 1
  io.out(words.hashLine(declaration.bundleHash, declaration.leaves, declaration.bytes))
  return 0
}

export async function run (parsed: Parsed, io: Io): Promise<number> {
  const loaded = projectAt(io.cwd, parsed.values['config'])
  const { project } = loaded
  if (project === undefined) {
    show(io, loaded.findings)
    return 1
  }
  const located = siteOf(project, loaded.shown)
  if (located.site === undefined) {
    show(io, located.findings)
    return 1
  }
  const { build } = located.site
  if (build === undefined) {
    io.out(words.buildNone(located.site.name))
    return 0
  }
  const standing = outNotBuilt(project, build)
  if (standing.length > 0) {
    show(io, standing)
    return 1
  }
  if (!parsed.switches.has('no-run')) {
    // The out folder the last build left is not the framework's output: it goes, so the command writes into an empty folder.
    if (writesOut(project, build) && existsSync(project.outDir) && outUnchanged(project)) rmSync(project.outDir, { recursive: true, force: true })
    io.out(words.buildRunning(build.command))
    const failed = runCommand(build.command, project.dir, io.env)
    if (failed !== undefined) {
      show(io, [problem(loaded.shown, failed.why)])
      return failed.status
    }
  }
  return assemble(parsed, io, project, build)
}
