// `orivon-sdk build`: what the project's source needs said first (the Permissions block), then the project built, by its own
// build command or by the adapter of its framework (what a command wrote read first for a page script with a Node built-in left
// in it, which its bundler's config lacks the SDK's plugin for), the folder that wrote staged in `.orivon/` with no `.gz` or `.br`
// copy in it, that folder's pages fitted to the policy Orivon serves a site under and given the visitor page, the manifest composed
// from `orivon.json` and what the source needs written into it, the folder put in place as the out folder (`dist/`) and declared
// as `hash` declares it, with `.orivon/build.json` saying what it was built from. A command whose own output is the out folder
// has it moved to `.orivon/raw` first, and an adapter builds there. Each step that can refuse runs before the out folder of the
// last build is replaced, so a build that stops there leaves that folder and its record as they were. An Electron app with a
// build of its own is read once that build has run, since it writes what the reading takes: the block is then said after it. A
// framework that runs its own Vite is stopped before its command runs when its config lacks the SDK's plugin and the code
// imports a Node module.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { clearOwnOut, isFolder, rawOf, runCommand } from '../adapters/command.ts'
import { failureFindings } from '../adapters/failure.ts'
import { adapterFor } from '../adapters/index.ts'
import { pluginFinding } from '../adapters/left-builtins.ts'
import { pluginLineMissing } from '../adapters/plugin-line.ts'
import { RAW, rawDirOf } from '../adapters/raw.ts'
import type { CommandSpec, Parsed } from '../args.ts'
import { RECORD_FILE, RECORD_PATH, digestOfFiles, gateRecord, outIsBuilt, outputDigest, recordText, unfinishedRecord } from '../bundle/build-record.ts'
import { sourceDigest, sourceOf } from '../bundle/build-source.ts'
import type { Source } from '../bundle/build-source.ts'
import { bundleForked } from '../bundle/forked.ts'
import { isInlineFile } from '../bundle/page.ts'
import { plainOf, withoutPrecompressed } from '../bundle/precompressed.ts'
import { prepareAndWrite } from '../bundle/prepare.ts'
import { withoutSourceMaps } from '../bundle/source-maps.ts'
import { fitTree } from '../bundle/tree.ts'
import type { FittedTree } from '../bundle/tree.ts'
import { visitorOptions, visitorSettingsOf, visitorTaken, writeVisitorFiles } from '../bundle/visitor.ts'
import { largePictures, picturesOf } from '../bundle/visitor-pictures.ts'
import { walkSite } from '../bundle/walk.ts'
import type { BundleFile } from '../bundle/walk.ts'
import type { Detection } from '../detect/types.ts'
import { layoutOf } from '../electron/app.ts'
import { placeIdentity } from '../electron/identity-script.ts'
import { placeWorklets } from '../worklets.ts'
import { hint, problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Io } from '../main.ts'
import { detectionOf } from '../manifest/compose.ts'
import { NOTHING_BUILT, buildPlugins } from '../plugins/build.ts'
import type { BuiltPlugins } from '../plugins/build.ts'
import { bundleExtras, loadPlugins, pluginManifests, pluginsLine } from '../plugins/find.ts'
import { placeInSite } from '../plugins/site.ts'
import { PLACED_FOLDERS } from '../plugins/place.ts'
import { buildLinux, buildsProgram } from '../linux/program.ts'
import type { LoadedPlugins } from '../plugins/find.ts'
import { saidEnv } from '../plugins/said.ts'
import { gateOf, makingOf, projectAt, siteOf } from '../project.ts'
import { placeServerFiles } from '../server/files.ts'
import { programOf } from '../terminal/settings.ts'
import { SERVER_FOLDER } from '../server/settings.ts'
import type { Build, Project, ResolvedGate } from '../project.ts'
import { STATE_FOLDER } from '../project-settings.ts'
import { shimRoot } from '../shim-location.ts'
import { MANIFEST_PATH, PLUGINS_FOLDER, fileName } from '../site.ts'
import { SDK_VERSION } from '../version.ts'
import * as words from '../words.ts'
import { siteReport } from './site-report.ts'

export const spec: CommandSpec = { values: ['config'], switches: ['no-run', 'full'] }

/** The folder the next out folder is made in, in `.orivon/`. */
const STAGING = 'staging'
/** The folder the scripts that pages fork are bundled in before they are staged, in `.orivon/`. */
const FORKED = 'forked'
const PAGE = /\.html?$/i

const show = (io: Io, found: readonly Finding[]): void => {
  for (const finding of found) io.out(words.findingLine(finding))
}

const isEmptyFolder = (path: string): boolean => !isFolder(path) || readdirSync(path).length === 0

/** What was built, before it is staged: how the folder that holds it is named in what `build` prints, and that folder, asked for only once the manifest is composed. */
interface Made {
  output: string
  raw: () => { dir?: string, findings: Finding[] }
  /** Whether the project's own command wrote it, with a bundler's config the SDK does not see, so its page scripts are read for a built-in left in them. */
  byCommand: boolean
}

/** The files of the folder the site is staged from, as the bundle would hold them, or the findings that say why it cannot be: what the walk refuses, or no entry page. */
function readOutput (raw: string, output: string, entry: string): { files: BundleFile[], findings: Finding[] } {
  const walked = walkSite(raw)
  if (walked.problems.length > 0) return { files: [], findings: walked.problems.map((found) => problem(found.file === MANIFEST_PATH ? output : `${output}/${found.file}`, found.what)) }
  const named = fileName(entry)
  return walked.files.some((file) => file.relative === named) ? { files: walked.files, findings: [] } : { files: [], findings: [problem(output, words.buildNoEntry(entry))] }
}

/**
 * The files of the output that are staged: all but the source maps, unless `keepSourceMaps` is set (`bundle/source-maps.ts`), with a
 * hint that counts them; and, for a site that is no Electron app's, all but the pre-compressed copies of files it holds
 * (`bundle/precompressed.ts`), with a warning that counts those and one that names each pre-compressed file with no plain file beside
 * it, which is shipped. An Electron app's own files are the Electron stage's, and stay as they are.
 */
function shipped (project: Project, output: string, files: readonly BundleFile[]): { files: readonly BundleFile[], findings: Finding[] } {
  const maps = project.settings.keepSourceMaps ? undefined : withoutSourceMaps(files)
  const said = maps === undefined || maps.left.length === 0 ? [] : [hint(output, words.buildSourceMapsLeftOut(maps.left.length, maps.bytes))]
  const staged = maps?.files ?? files
  if (project.settings.electron !== undefined) return { files: staged, findings: said }
  const found = withoutPrecompressed(staged)
  return {
    files: found.files,
    findings: [
      ...(found.twins === 0 ? [] : [warning(output, words.buildPrecompressedTwins(found.twins))]),
      ...found.alone.map((path) => warning(`${output}/${path}`, words.buildPrecompressedAlone(basename(plainOf(path))))),
      ...said
    ]
  }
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
 * that is not the folder the project's framework writes by itself (`own`). `build` removes that folder to replace it, so it removes
 * only one a build made; the record stays from the first build on, finished or not.
 */
function outNotBuilt (project: Project, own: string | undefined): Finding[] {
  if (own?.toLowerCase() === project.settings.out.toLowerCase() || isEmptyFolder(project.outDir) || outIsBuilt(project)) return []
  return [problem(project.settings.out, words.buildSiteNotBuilt(RECORD_PATH))]
}

/**
 * The out folder made in `.orivon/staging`, its pages fitted and given the visitor page, and then put in place of the out folder:
 * the record is marked unfinished first, so a build that stops from here on leaves a folder that is known as a build's and that no
 * command reads. The visitor page's files are written after the pages are fitted, so they are never read as pages of the site.
 * `identify` runs on the staged pages before they are fitted: what it places in a page is then a script of the page as the fitting
 * reads it, behind the visitor page. Findings when it cannot be made.
 */
function install (project: Project, files: readonly BundleFile[], source: Source, gate: ResolvedGate, identify: (staging: string) => Finding[], plugins: BuiltPlugins): { fitted?: FittedTree, served?: number, findings: Finding[] } {
  const staging = join(project.stateDir, STAGING)
  try {
    mkdirSync(project.stateDir, { recursive: true })
    stage(staging, files, source)
    const identified = identify(staging)
    if (identified.some((found) => found.level === 'problem')) return { findings: identified }
    const fitted = fitTree(staging, visitorOptions(visitorSettingsOf(gate, source.waits)))
    if (fitted.findings.some((found) => found.level === 'problem')) return { findings: [...identified, ...fitted.findings] }
    if (gate.mode !== 'off' && fitted.pages.length > 0) writeVisitorFiles(staging, picturesOf(project.dir, gate))
    // A site that is no Electron app's: the app's own stage places the files of one that is.
    const placed = project.settings.electron === undefined && plugins.files.size > 0
      ? placeInSite(staging, plugins, files.filter((file) => PAGE.test(file.relative)).map((file) => file.relative))
      : []
    if (placed.some((found) => found.level === 'problem')) return { findings: [...identified, ...fitted.findings, ...placed] }
    // After the pages are fitted: what a server reads is never rewritten.
    const served = programOf(project.settings) === undefined ? 0 : placeServerFiles(project, staging)
    writeFileSync(join(project.stateDir, RECORD_FILE), unfinishedRecord(project.settings.out))
    rmSync(project.outDir, { recursive: true, force: true })
    mkdirSync(dirname(project.outDir), { recursive: true })
    renameSync(staging, project.outDir)
    return { fitted, served, findings: [...identified, ...fitted.findings, ...placed] }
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

/** A problem where the site's own files are in the folder the plugins' files go to. */
function ownPluginsFolder (project: Project, plugins: LoadedPlugins, files: readonly BundleFile[]): Finding[] {
  if (plugins.plugins.length === 0) return []
  const { electron } = project.settings
  // An Electron app's own stage has placed the plugins' files in the output by now, so its page folder is what is asked.
  const taken = PLACED_FOLDERS.filter((folder) => (electron === undefined
    ? files.some((file) => file.relative.startsWith(`${folder}/`))
    : existsSync(join(project.dir, layoutOf(electron).folder, folder))))
  return taken.map((folder) => problem(folder, words.pluginOwnFolder(folder)))
}

/** Everything after the project is built: stage, fit, declare, record. The exit code, and the lines it printed. */
async function assemble (parsed: Parsed, io: Io, project: Project, detected: Detection, made: Made, plugins: LoadedPlugins, built: BuiltPlugins): Promise<number> {
  const composed = sourceOf(project, detected, pluginManifests(plugins))
  const raw = composed.source === undefined ? undefined : made.raw()
  const output = composed.source === undefined || raw?.dir === undefined ? undefined : readOutput(raw.dir, made.output, composed.source.entry)
  if (composed.source === undefined || raw?.dir === undefined || output === undefined || output.findings.length > 0) {
    show(io, [...composed.findings, ...(raw?.findings ?? []), ...(output?.findings ?? [])])
    return 1
  }
  const { source } = composed
  const clash = ownPluginsFolder(project, plugins, output.files)
  if (clash.length > 0) {
    show(io, clash)
    return 1
  }
  const { files, findings: compressed } = shipped(project, made.output, output.files)
  const left = made.byCommand ? pluginFinding(project, made.output, files) : undefined
  show(io, [...composed.findings, ...compressed, ...(left === undefined ? [] : [left])])
  if (left?.level === 'problem') return 1
  const gate = gateOf(project.settings)
  show(io, gate.mode === 'off' ? [] : largePictures(project.dir, gate))
  const taken = gate.mode === 'off' ? [] : visitorTaken(made.output, files)
  if (taken.length > 0) {
    show(io, taken)
    return 1
  }
  const outputHash = digestOfFiles(output.files)
  const scratch = join(project.stateDir, FORKED)
  const forked = await bundleForked({ project, forks: detected.forks ?? [], files, shim: shimRoot(io.env), scratch, extras: bundleExtras(project, plugins) })
  show(io, forked.findings)
  if (forked.findings.some((found) => found.level === 'problem')) {
    rmSync(scratch, { recursive: true, force: true })
    return 1
  }
  const installed = install(project, forked.files, source, gate, (staging) => [...placeIdentity({ project, detected, dir: staging, shim: shimRoot(io.env) }), ...placeWorklets({ detected, dir: staging, shim: shimRoot(io.env) })], built)
  rmSync(scratch, { recursive: true, force: true })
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
  const replaced = files.some((file) => file.relative === MANIFEST_PATH)
  io.out(words.buildCopied(made.output, project.settings.out, forked.files.length - (replaced ? 1 : 0)))
  if (replaced) show(io, [hint(`${made.output}/${MANIFEST_PATH}`, words.buildManifestReplaced)])
  if (forked.placed.length > 0) io.out(words.forkedBundled(forked.placed.length))
  io.out(pagesLine(files, installed.fitted))
  if ((installed.served ?? 0) > 0) io.out(words.serverCopied(installed.served ?? 0, SERVER_FOLDER, programOf(project.settings)?.block))
  for (const line of visitorLine(gate, installed.fitted)) io.out(line)
  show(io, installed.findings)
  const written = writeRecord(project, {
    sdk: SDK_VERSION,
    out: project.settings.out,
    manifest: sourceDigest(project),
    output: outputHash,
    gate: gateRecord(gate, project.dir),
    site: declaration.bundleHash,
    written: outputDigest(project.outDir) ?? ''
  })
  show(io, written)
  if (written.length > 0) return 1
  io.out(words.hashLine(declaration.bundleHash, declaration.leaves, declaration.bytes))
  return 0
}

/** The project built by its command (not run again with `--no-run`); the exit code to end in when the command did not succeed. */
function byCommand (io: Io, project: Project, build: Build, shown: string, noRun: boolean): Made | { status: number } {
  if (!noRun) {
    clearOwnOut(project, build)
    io.out(words.buildRunning(build.command))
    const failed = runCommand(build.command, project.dir, { ...io.env, ...saidEnv() })
    if (failed !== undefined) {
      show(io, [problem(shown, failed.why)])
      return { status: failed.status }
    }
  }
  return { output: build.output, raw: () => rawOf(project, build, noRun), byCommand: true }
}

/** The project built by the adapter of its framework into `.orivon/raw` (the last one it built there, with `--no-run`); the exit code to end in when it could not be. */
async function byAdapter (io: Io, project: Project, noRun: boolean, plugins: LoadedPlugins): Promise<Made | { status: number }> {
  const output = `${STATE_FOLDER}/${RAW}`
  if (noRun) return { output, raw: () => (isFolder(rawDirOf(project)) ? { dir: rawDirOf(project), findings: [] } : { findings: [problem(output, words.buildNoOutputNoRun)] }), byCommand: false }
  try {
    const adapter = await adapterFor(project)
    const { rawDir } = await adapter.build({ project, mode: 'build', shim: shimRoot(io.env), log: (line) => { io.out(line) }, plugins })
    return { output, raw: () => ({ dir: rawDir, findings: [] }), byCommand: false }
  } catch (error) {
    show(io, failureFindings(error))
    return { status: 1 }
  }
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
  const making = makingOf(project)
  if (making === undefined) {
    io.out(words.buildNone(located.site.name))
    return 0
  }
  const standing = outNotBuilt(project, making.output)
  if (standing.length > 0) {
    show(io, standing)
    return 1
  }
  const noRun = parsed.switches.has('no-run')
  // Before the display reads the program: what it asks of the site depends on what the program is.
  if (!noRun && await buildsProgram(project)) {
    const why = await buildLinux(project, { env: io.env, say: (line) => { io.out(line) } })
    if (why !== undefined) {
      show(io, [problem(loaded.shown, why)])
      return 1
    }
  }
  const plugins = await loadPlugins(project, { mode: 'build', env: io.env })
  const found = pluginsLine(plugins)
  if (found !== undefined) io.out(found)
  show(io, plugins.findings)
  if (plugins.findings.some((finding) => finding.level === 'problem')) return 1
  // A module a bundle takes may be one a plugin's build writes, so every build ends before the site is made. An Electron app's own stage runs them.
  let built = NOTHING_BUILT
  if (project.settings.electron === undefined && plugins.plugins.length > 0) {
    const prepared = await buildPlugins(project, plugins)
    show(io, prepared.findings)
    if (prepared.built === undefined) return 1
    built = prepared.built
  }
  /** What the source needs as it is now, said. */
  const read = async (): Promise<Detection> => {
    const detected = await detectionOf(project, plugins)
    for (const line of siteReport(project, detected, { full: parsed.switches.has('full') })) io.out(line)
    return detected
  }
  // An Electron app's own build writes files the reading takes: the scripts of its pages, and a main process that build makes.
  // Read before it, a folder it has never run in shows none of them, and the site would declare less than the next build's.
  const afterBuild = project.settings.electron?.build !== undefined && !noRun
  const before = afterBuild ? undefined : await read()
  // A framework run by its own command is stopped before the command runs when its config lacks the plugin the code needs (`plugin-line.ts`).
  const lacking = before === undefined || noRun ? undefined : await pluginLineMissing(project, before)
  if (lacking !== undefined) {
    show(io, [lacking])
    return 1
  }
  const made = making.build === undefined ? await byAdapter(io, project, noRun, plugins) : byCommand(io, project, making.build, loaded.shown, noRun)
  return 'status' in made ? made.status : assemble(parsed, io, project, before ?? await read(), made, plugins, built)
}
