// `.orivon/build.json`: what `build` made the out folder from, as digests, and the check that a command which reads the
// built site makes first, so a site built from an older `orivon.json` or output never passes for the one that is there now.
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { isFields, problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Io } from '../main.ts'
import { gateOf, makingOf, projectAt } from '../project.ts'
import type { Build, Project, ResolvedGate } from '../project.ts'
import { STATE_FOLDER } from '../project-settings.ts'
import * as words from '../words.ts'
import { sourceDigest } from './build-source.ts'
import { VISITOR_FILES, visitorBytes } from './visitor.ts'
import { picturesDigest } from './visitor-pictures.ts'
import { walkSite } from './walk.ts'
import type { BundleFile } from './walk.ts'

export const RECORD_FILE = 'build.json'

/** The record as a developer types its path from the project. */
export const RECORD_PATH = `${STATE_FOLDER}/${RECORD_FILE}`

/** What the visitor page was placed from: the settings, and the package's files and the project's pictures when it was placed. */
export interface GateRecord {
  mode: string
  address?: string
  mount?: string
  title?: string
  description?: string
  icon?: string
  background?: string
  /** The digest of the seven files of `orivon-site`'s gate/ folder: see `visitorDigest`. Left out when the gate is off. */
  files?: string
  /** The digest of the project's icon and background picture as they were copied: see `picturesDigest`. Left out for none, and when the gate is off. */
  pictures?: string
}

/** The members of a gate record that are text, in the order the record writes them. */
const RECORD_TEXT = ['address', 'mount', 'title', 'description', 'icon', 'background', 'files', 'pictures'] as const

export interface BuildRecord {
  sdk: string
  /** The out folder the build wrote: the mark that says that folder is a build's, which `build` alone replaces. */
  out: string
  /** The digest of the manifest `orivon.json` and `package.json` give: see `sourceDigest`. */
  manifest: string
  /** The digest of the build's output folder as the framework wrote it: see `outputDigest`. */
  output: string
  /** What the visitor page was made from. */
  gate: GateRecord
  /** The bundle hash of the out folder. */
  site: string
  /** The digest of the out folder as the build left it. */
  written: string
}

const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex')

/** The digest of `bytes`, as the record writes it. */
export const digestOf = (bytes: Buffer): string => `sha256:${sha256(bytes)}`

/** The digest of `files`: each as its path and the hash of its content on a line of their own, in the order given (the order of their canonical paths). */
export const digestOfFiles = (files: readonly BundleFile[]): string => digestOf(Buffer.from(files.map((file) => `${file.relative}\0${sha256(readFileSync(file.absolute))}\n`).join(''), 'utf8'))

/** The digest of the seven files of the visitor page, as they are in the installed package: each name and the hash of its bytes on a line of their own, in the order of their names. */
export const visitorDigest = (): string => digestOf(Buffer.from([...VISITOR_FILES].sort().map((name) => `${name}\0${sha256(visitorBytes(name))}\n`).join(''), 'utf8'))

/** What the record holds of the visitor page for `gate` of the project at `dir`: its settings, and the digests of the package's files and of the pictures unless the gate is off. */
export function gateRecord (gate: ResolvedGate, dir: string): GateRecord {
  if (gate.mode === 'off') return { ...gate }
  const pictures = picturesDigest(dir, gate)
  return { ...gate, files: visitorDigest(), ...(pictures === undefined ? {} : { pictures }) }
}

/** The digest of the folder at `folder`: of each file the bundle would hold. Undefined when `folder` is no folder. */
export function outputDigest (folder: string): string | undefined {
  try {
    return statSync(folder).isDirectory() ? digestOfFiles(walkSite(folder).files) : undefined
  } catch {
    return undefined
  }
}

/** Whether the build's output folder is the out folder itself, as a framework whose own output is `dist` has it. */
export const writesOut = (project: Project, build: Build): boolean => build.output.toLowerCase() === project.settings.out.toLowerCase()

/** The text `build.json` holds: the same bytes for the same record, with no time and no machine path. */
export const recordText = (record: BuildRecord): string => `${JSON.stringify(record, null, 2)}\n`

/**
 * What the record holds from the moment `build` puts the out folder in place until that folder is declared: the folder is a
 * build's, and no command reads it yet.
 */
export const unfinishedRecord = (out: string): string => `${JSON.stringify({ unfinished: true, out }, null, 2)}\n`

type Read = { record: Pick<BuildRecord, 'out' | 'manifest' | 'output' | 'gate' | 'written'> } | { unfinished: true, out: unknown } | { why: string } | undefined

/** The record of `project`, that it marks a build that did not finish, or why it is none. */
function readRecord (project: Project): Read {
  let text: string
  try {
    text = readFileSync(join(project.stateDir, RECORD_FILE), 'utf8')
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? undefined : { why: (error as Error).message }
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { why: 'it is not JSON' }
  }
  if (isFields(raw) && raw['unfinished'] === true) return { unfinished: true, out: raw['out'] }
  if (!isFields(raw) || typeof raw['manifest'] !== 'string' || typeof raw['output'] !== 'string' || typeof raw['out'] !== 'string' || typeof raw['written'] !== 'string') return { why: 'it holds no out folder and digests' }
  const gate = raw['gate']
  if (!isFields(gate) || typeof gate['mode'] !== 'string') return { why: 'it holds no gate record' }
  const members: Omit<GateRecord, 'mode'> = Object.fromEntries(RECORD_TEXT.flatMap((key) => (typeof gate[key] === 'string' ? [[key, gate[key]]] : [])))
  return { record: { out: raw['out'], manifest: raw['manifest'], output: raw['output'], written: raw['written'], gate: { mode: gate['mode'], ...members } } }
}

/** Whether a build wrote the out folder of `project` as it is named now: the record says so, finished or not. */
export function outIsBuilt (project: Project): boolean {
  const read = readRecord(project)
  return read !== undefined && ('record' in read ? read.record.out === project.settings.out : 'unfinished' in read && read.out === project.settings.out)
}

/** Whether the out folder is the one the last finished build left, unchanged since. */
export function outUnchanged (project: Project): boolean {
  const read = readRecord(project)
  return read !== undefined && 'record' in read && read.record.out === project.settings.out && outputDigest(project.outDir) === read.record.written
}

/**
 * The phrases for what of the visitor page changed since `was` was recorded: the mode, the address, the mount, the title or the description,
 * the pictures (where either is placed, by their paths and their bytes) and, when both placed it, the package's files.
 */
function gateChanges (was: GateRecord, now: GateRecord): string[] {
  const placed = was.mode !== 'off' && now.mode !== 'off'
  return [
    ...(was.mode === now.mode ? [] : [words.buildGateMode]),
    ...(was.address === now.address ? [] : [words.buildGateAddress]),
    ...(was.mount === now.mount ? [] : [words.buildGateMount]),
    ...(was.title === now.title && was.description === now.description ? [] : [words.buildGateText]),
    ...(!placed || (was.icon === now.icon && was.background === now.background && was.pictures === now.pictures) ? [] : [words.buildGatePictures]),
    ...(was.files === undefined || now.files === undefined || was.files === now.files ? [] : [words.buildGateFiles])
  ]
}

/**
 * What stops a command that reads the out folder `build` made: no record of a build, one of a build that did not finish, one that is
 * not a record, or a manifest, output folder or visitor page that is not what the record says the site was built from. An output
 * folder beside the out folder that is gone is not stale (a job that kept only the out folder); an output that is the out folder
 * itself is held to what the build left there. Nothing for a project whose site is files already.
 */
export function staleBuild (project: Project): Finding[] {
  const making = makingOf(project)
  if (making === undefined) return []
  const { build } = making
  const read = readRecord(project)
  if (read === undefined) return [problem(RECORD_PATH, words.buildFirst)]
  if ('unfinished' in read) return [problem(RECORD_PATH, words.buildUnfinished)]
  if ('why' in read) return [problem(RECORD_PATH, words.buildRecordUnreadable(read.why))]
  // What an adapter builds is staged from `.orivon/`, which only `build` writes: the out folder is held to what the build left there.
  const beside = build === undefined || writesOut(project, build) ? undefined : build.output
  const own = beside === undefined
  const output = outputDigest(beside === undefined ? project.outDir : join(project.dir, beside))
  const changed = [
    ...(sourceDigest(project) === read.record.manifest ? [] : [words.buildManifestSource]),
    ...(output === undefined || output === (own ? read.record.written : read.record.output) ? [] : [words.buildOutputFolder(build?.output ?? project.settings.out)]),
    ...gateChanges(read.record.gate, gateRecord(gateOf(project.settings), project.dir))
  ]
  return changed.length === 0 ? [] : [problem(RECORD_PATH, words.buildChanged(changed))]
}

/** Prints what `staleBuild` finds for the project at `path` (or in the current folder) and says whether there was any: the one call a command makes before it reads the site. */
export function refuseStale (io: Io, path?: string): boolean {
  const { project } = projectAt(io.cwd, path)
  const found = project === undefined ? [] : staleBuild(project)
  for (const finding of found) io.out(words.findingLine(finding))
  return found.length > 0
}
