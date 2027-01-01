// `orivon-sdk release ipns`: the site built and declared, packed as `pack` packs it, and signed under the project's IPNS
// name, written as one package file in `orivon-release/`. The name's key stays on this computer (`release/keys.ts`); the
// project file keeps only the name. `release github-ipns` (`release-github.ts`) packs and signs through the same code.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CommandSpec, Parsed } from '../args.ts'
import { prepare, prepareAndWrite } from '../bundle/prepare.ts'
import { packFolder } from '../car.ts'
import { problem } from '../findings.ts'
import type { Fields } from '../findings.ts'
import type { Io } from '../main.ts'
import { makingOf, projectAt } from '../project.ts'
import type { Project } from '../project.ts'
import { RELEASE_FOLDER } from '../project-settings.ts'
import { signRecord } from '../release/ipns.ts'
import type { IpnsKey } from '../release/ipns.ts'
import { createKey, keyPath, keysFolder, lastRecord, loadKey, writeLastRecord } from '../release/keys.ts'
import { MOST_BYTES, packageName, packageOf } from '../release/package.ts'
import { MANIFEST_PATH } from '../site.ts'
import { SDK_VERSION } from '../version.ts'
import * as words from '../words.ts'
import { run as build } from './build.ts'
import { ignoreFolders } from './init-ignore.ts'
import { indentOf } from './init-visitor.ts'
import { refusals } from './pack.ts'

export const spec: CommandSpec = { values: ['config', 'repo'], switches: ['yes', 'pull-request'], positional: ['target'], required: 0 }

/** Ten years, the longest a record is good for, and how long a node keeps the answer before it asks again. */
const VALID_HOURS = 87_672
const TTL_SECONDS = 300

export interface Held {
  name: string
  key: IpnsKey
  created: boolean
}

/** The name written into the project file, which is made when there is none; every other key stays as it is. */
function writeName (project: Project, name: string): void {
  const path = project.file ?? join(project.dir, words.PROJECT_FILE)
  const text = project.file === null ? '{}' : readFileSync(path, 'utf8')
  writeFileSync(path, `${JSON.stringify({ ...JSON.parse(text) as Fields, ipns: name }, null, indentOf(text))}\n`)
}

/** The key this computer holds for `name`, or undefined after saying why there is none. */
export function heldKey (io: Io, name: string, folder: string, shown: string): Held | undefined {
  try {
    const key = loadKey(folder, name)
    if (key !== 'missing' && key !== 'damaged') return { name, key, created: false }
    const sentence = key === 'missing' ? words.releaseKeyMissing : words.releaseKeyDamaged
    io.out(words.findingLine(problem(shown, sentence(name, keyPath(folder, name)))))
  } catch (error) {
    io.out(words.findingLine(problem(shown, words.releaseKeyFailed((error as Error).message))))
  }
  return undefined
}

/** The project's key: the one of the name it has, or a new one whose name is written into the project file. Undefined after saying why there is none. */
export function keyOfProject (io: Io, project: Project, folder: string, shown: string): Held | undefined {
  const name = project.settings.ipns
  if (name !== undefined) return heldKey(io, name, folder, shown)
  let made: ReturnType<typeof createKey>
  try {
    made = createKey(folder)
  } catch (error) {
    io.out(words.findingLine(problem(shown, words.releaseKeyFailed((error as Error).message))))
    return undefined
  }
  try {
    writeName(project, made.name)
  } catch (error) {
    io.out(words.findingLine(problem(shown, words.releaseNameNotWritten((error as Error).message, keyPath(folder, made.name)))))
    return undefined
  }
  return { ...made, created: true }
}

/**
 * The greater of one more than the last record's sequence and the time in seconds. GitHub's workflow numbers its records
 * by the time, so a record signed here after one signed there is still the newer of the two.
 */
function nextSequence (folder: string, name: string, now: Date): number {
  const last = lastRecord(folder, name)
  return Math.max(last === undefined ? 0 : last.sequence + 1, Math.floor(now.getTime() / 1000))
}

export interface Packed {
  project: Project
  /** The project file as a finding names it. */
  shown: string
  siteName: string
  cid: string
  car: Buffer
  bytes: number
}

/** The site built, declared and packed, or the exit code after saying what stops it. Makes no key. */
export async function packSite (parsed: Parsed, io: Io, command: string): Promise<Packed | number> {
  const config = parsed.values['config']
  const loaded = projectAt(io.cwd, config)
  const values: Record<string, string> = config === undefined ? {} : { config }
  if (loaded.project !== undefined && makingOf(loaded.project) !== undefined) {
    const built = await build({ values, switches: new Set(), positional: [] }, io)
    if (built !== 0) return built
  }
  // `hash` first, then the folder read again as it now stands: what was stale before the write is not after it.
  const declared = await prepareAndWrite(io.cwd, config)
  const { findings, prepared } = declared.prepared === undefined ? declared : await prepare(io.cwd, config)
  const refused = prepared === undefined ? findings : await refusals(prepared, command)
  if (prepared === undefined || refused.length > 0) {
    for (const finding of refused) io.out(words.findingLine(finding))
    return 1
  }
  const { declaration, project, manifest } = prepared
  const bytes = declaration.files.reduce((total, file) => total + file.size, 0)
  const packed = await packFolder(declaration.files)
  const parts: Uint8Array[] = []
  if (bytes >= MOST_BYTES || (await packed.writeCar((part) => { parts.push(part) })).bytes >= MOST_BYTES) {
    io.out(words.findingLine(problem(MANIFEST_PATH, words.releaseTooLarge('1 GiB'))))
    return 1
  }
  const siteName = typeof manifest['name'] === 'string' ? manifest['name'] : ''
  return { project, shown: loaded.shown, siteName, cid: packed.cid, car: Buffer.concat(parts), bytes }
}

/** The record signed and the package file written, with what was added to `.gitignore` said; undefined after saying why not. */
export function writePackage (io: Io, packed: Packed, folder: string, held: Held): { path: string, ignored: string[] } | undefined {
  const { project, siteName, cid, car, bytes } = packed
  const now = new Date()
  const sequence = nextSequence(folder, held.name, now)
  const validUntil = new Date(now.getTime() + VALID_HOURS * 3_600_000).toISOString()
  const record = signRecord(held.key, { value: `/ipfs/${cid}`, validity: validUntil, ttlSeconds: TTL_SECONDS, sequence })
  const out = join(project.dir, RELEASE_FOLDER)
  const path = join(out, packageName(siteName, now))
  try {
    // The sequence is kept before the package exists: a number skipped costs nothing, a number signed twice does.
    writeLastRecord(folder, held.name, { sequence, cid, validUntil })
    mkdirSync(out, { recursive: true })
    writeFileSync(path, packageOf({ siteName, cid, car, bytes, name: held.name, sequence, validUntil, record, sdkVersion: SDK_VERSION, now }))
  } catch (error) {
    io.out(words.findingLine(problem(path, words.cannotWrite(path, (error as Error).message))))
    return undefined
  }
  const ignored = ignoreFolders(project.dir, [RELEASE_FOLDER])
  if (ignored.length > 0) io.out(words.initIgnored(ignored))
  return { path, ignored }
}

export async function run (parsed: Parsed, io: Io): Promise<number> {
  const target = parsed.positional[0]
  if (target === 'github-ipns') return (await import('./release-github.ts')).runGithub(parsed, io)
  if (target !== 'ipns') {
    io.err(words.usageError(words.releaseTarget(target)))
    return 2
  }
  const other = [...parsed.switches, ...Object.keys(parsed.values)].find((name) => name !== 'config')
  if (other !== undefined) {
    io.err(words.usageError(words.unknownOption('release ipns', `--${other}`)))
    return 2
  }
  const packed = await packSite(parsed, io, 'orivon-sdk release ipns')
  if (typeof packed === 'number') return packed
  const folder = keysFolder(io.cwd, io.env)
  const held = keyOfProject(io, packed.project, folder, packed.shown)
  if (held === undefined) return 1
  const written = writePackage(io, packed, folder, held)
  if (written === undefined) return 1
  io.out(held.created ? words.releaseKeyCreated : words.releaseKeyFound)
  io.out(words.releaseAdded(packed.cid, held.name))
  io.out(words.releasePackage(written.path))
  io.out('')
  io.out(words.LAUNCH_LINE)
  return 0
}
