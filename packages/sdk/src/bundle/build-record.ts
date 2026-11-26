// `<out>/build.json`: what `build` made the site folder from, as digests, and the check that a command which reads the
// built site makes first, so a tree built from an older manifest or output never passes for the one that is there now.
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULTS, gateOf, loadConfig } from '../config.ts'
import type { Config, ResolvedGate } from '../config.ts'
import { isFields, problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Io } from '../main.ts'
import * as words from '../words.ts'
import { VISITOR_FILES, visitorBytes } from './visitor.ts'
import { walkSite } from './walk.ts'
import type { BundleFile } from './walk.ts'

export const RECORD_FILE = 'build.json'

/** What the visitor page was placed from: the settings, and the package's files when it was placed. */
export interface GateRecord {
  mode: string
  address?: string
  mount?: string
  /** The digest of the five files of `@orivon/site`'s gate/ folder: see `visitorDigest`. Left out when the gate is off. */
  files?: string
}

export interface BuildRecord {
  sdk: string
  /** The digest of the manifest source's bytes. */
  manifest: string
  /** The digest of the output folder: see `outputDigest`. */
  output: string
  /** What the visitor page was made from. */
  gate: GateRecord
  /** The bundle hash of the site folder. */
  site: string
}

const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex')

/** The digest of `bytes`, as the record writes it. */
export const digestOf = (bytes: Buffer): string => `sha256:${sha256(bytes)}`

/** The manifest source of a project with a `build`: the file `manifest` names, `orivon.json` when it names none. */
export const sourceNameOf = (config: Config): string => config.manifest ?? DEFAULTS.manifest

/** The digest of `files`: each as its path and the hash of its content on a line of their own, in the order given (the order of their canonical paths). */
export const digestOfFiles = (files: readonly BundleFile[]): string => digestOf(Buffer.from(files.map((file) => `${file.relative}\0${sha256(readFileSync(file.absolute))}\n`).join(''), 'utf8'))

/** The digest of the five files of the visitor page, as they are in the installed package: each name and the hash of its bytes on a line of their own, in the order of their names. */
export const visitorDigest = (): string => digestOf(Buffer.from([...VISITOR_FILES].sort().map((name) => `${name}\0${sha256(visitorBytes(name))}\n`).join(''), 'utf8'))

/** What the record holds of the visitor page for `gate`: its settings, and the digest of the package's files unless the gate is off. */
export const gateRecord = (gate: ResolvedGate): GateRecord => ({ ...gate, ...(gate.mode === 'off' ? {} : { files: visitorDigest() }) })

/** The digest of the output folder at `folder`: of each file the bundle would hold. Undefined when `folder` is no folder. */
export function outputDigest (folder: string): string | undefined {
  try {
    return statSync(folder).isDirectory() ? digestOfFiles(walkSite(folder).files) : undefined
  } catch {
    return undefined
  }
}

/** The text `build.json` holds: the same bytes for the same record, with no time and no machine path. */
export const recordText = (record: BuildRecord): string => `${JSON.stringify(record, null, 2)}\n`

/**
 * What the record holds from the moment `build` puts a site folder in place until that folder is declared: the folder is a
 * build's, and no command reads it yet.
 */
export const UNFINISHED_RECORD = `${JSON.stringify({ unfinished: true }, null, 2)}\n`

/** The record at `path`, that it marks a build that did not finish, or why it is none. */
function readRecord (path: string): { record: { manifest: string, output: string, gate: GateRecord } } | { unfinished: true } | { why: string } | undefined {
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? undefined : { why: (error as Error).message }
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { why: 'it is not JSON' }
  }
  if (isFields(raw) && raw['unfinished'] === true) return { unfinished: true }
  if (!isFields(raw) || typeof raw['manifest'] !== 'string' || typeof raw['output'] !== 'string') return { why: 'it holds no manifest and output digest' }
  const gate = raw['gate']
  if (!isFields(gate) || typeof gate['mode'] !== 'string') return { why: 'it holds no gate record' }
  const members = (key: 'address' | 'mount' | 'files'): { [name in typeof key]?: string } => (typeof gate[key] === 'string' ? { [key]: gate[key] } : {})
  return { record: { manifest: raw['manifest'], output: raw['output'], gate: { mode: gate['mode'], ...members('address'), ...members('mount'), ...members('files') } } }
}

/** The phrases for what of the visitor page changed since `was` was recorded: the mode, the address, the mount and, when both placed it, the package's files. */
function gateChanges (was: GateRecord, now: GateRecord): string[] {
  return [
    ...(was.mode === now.mode ? [] : [words.buildGateMode]),
    ...(was.address === now.address ? [] : [words.buildGateAddress]),
    ...(was.mount === now.mount ? [] : [words.buildGateMount]),
    ...(was.files === undefined || now.files === undefined || was.files === now.files ? [] : [words.buildGateFiles])
  ]
}

/**
 * What stops a command that reads the site folder `build` made: no record of a build, one of a build that did not finish, one that is not a record, or a manifest
 * source, output folder or visitor page that is not what the record says the site was built from. An output folder that is gone is not
 * stale (a job that kept only `out/`). Nothing for a project with no `build`.
 */
export function staleBuild (root: string, config: Config): Finding[] {
  if (config.build === undefined) return []
  const file = `${config.out}/${RECORD_FILE}`
  const read = readRecord(join(root, config.out, RECORD_FILE))
  if (read === undefined) return [problem(file, words.buildFirst)]
  if ('unfinished' in read) return [problem(file, words.buildUnfinished)]
  if ('why' in read) return [problem(file, words.buildRecordUnreadable(read.why))]
  const name = sourceNameOf(config)
  let source: string | undefined
  try {
    source = digestOf(readFileSync(join(root, name)))
  } catch {
    source = undefined
  }
  const output = outputDigest(join(root, config.build.output))
  const changed = [
    ...(source === read.record.manifest ? [] : [words.buildManifestSource(name)]),
    ...(output === undefined || output === read.record.output ? [] : [words.buildOutputFolder(config.build.output)]),
    ...gateChanges(read.record.gate, gateRecord(gateOf(config)))
  ]
  return changed.length === 0 ? [] : [problem(file, words.buildChanged(changed))]
}

/** Prints what `staleBuild` finds for the project file at `path` (or in the current folder) and says whether there was any: the one call a command makes before it reads the site. */
export function refuseStale (io: Io, path?: string): boolean {
  const loaded = loadConfig(io.cwd, path)
  const found = loaded.config === undefined ? [] : staleBuild(loaded.root, loaded.config)
  for (const finding of found) io.out(words.findingLine(finding))
  return found.length > 0
}
