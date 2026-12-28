// `orivon-sdk release ipns`: the site built and declared, packed as `pack` packs it, and signed under the project's IPNS
// name, written as one package file in `orivon-release/`. The name's key stays on this computer (`release/keys.ts`); the
// project file keeps only the name.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CommandSpec, Parsed } from '../args.ts'
import { prepare, prepareAndWrite } from '../bundle/prepare.ts'
import { packFolder } from '../car.ts'
import { problem, warning } from '../findings.ts'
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

export const spec: CommandSpec = { values: ['config'], switches: [], positional: ['target'], required: 0 }

/** Ten years, the longest a record is good for, and how long a node keeps the answer before it asks again. */
const VALID_HOURS = 87_672
const TTL_SECONDS = 300

interface Held {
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

/** The project's key: the one of the name it has, or a new one whose name is written into the project file. Undefined after saying why there is none. */
function keyOfProject (io: Io, project: Project, folder: string, shown: string): Held | undefined {
  const name = project.settings.ipns
  try {
    if (name === undefined) {
      const made = createKey(folder)
      writeName(project, made.name)
      return { ...made, created: true }
    }
    const key = loadKey(folder, name)
    if (key !== 'missing' && key !== 'damaged') return { name, key, created: false }
    const sentence = key === 'missing' ? words.releaseKeyMissing : words.releaseKeyDamaged
    io.out(words.findingLine(problem(shown, sentence(name, keyPath(folder, name)))))
  } catch (error) {
    io.out(words.findingLine(problem(shown, words.releaseKeyFailed((error as Error).message))))
  }
  return undefined
}

/** One more than the last record's sequence, 0 for a new name; the time in seconds when the last one is not known. */
function nextSequence (io: Io, folder: string, held: Held, now: Date): number {
  if (held.created) return 0
  const last = lastRecord(folder, held.name)
  if (last !== undefined) return last.sequence + 1
  const sequence = Math.floor(now.getTime() / 1000)
  const path = keyPath(folder, held.name)
  io.out(words.findingLine(warning(path, words.releaseNoState(path.replace(/\.key$/, '.json'), sequence))))
  return sequence
}

export async function run (parsed: Parsed, io: Io): Promise<number> {
  const target = parsed.positional[0]
  if (target !== 'ipns') {
    io.err(words.usageError(words.releaseTarget(target)))
    return 2
  }
  const config = parsed.values['config']
  const loaded = projectAt(io.cwd, config)
  if (loaded.project !== undefined && makingOf(loaded.project) !== undefined) {
    const built = await build({ values: parsed.values, switches: new Set(), positional: [] }, io)
    if (built !== 0) return built
  }
  // `hash` first, then the folder read again as it now stands: what was stale before the write is not after it.
  const declared = await prepareAndWrite(io.cwd, config)
  const { findings, prepared } = declared.prepared === undefined ? declared : await prepare(io.cwd, config)
  const refused = prepared === undefined ? findings : await refusals(prepared, 'orivon-sdk release ipns')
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
  const folder = keysFolder(io.cwd, io.env)
  const held = keyOfProject(io, project, folder, loaded.shown)
  if (held === undefined) return 1
  const now = new Date()
  const sequence = nextSequence(io, folder, held, now)
  const validUntil = new Date(now.getTime() + VALID_HOURS * 3_600_000).toISOString()
  const record = signRecord(held.key, { value: `/ipfs/${packed.cid}`, validity: validUntil, ttlSeconds: TTL_SECONDS, sequence })
  const siteName = typeof manifest['name'] === 'string' ? manifest['name'] : ''
  const out = join(project.dir, RELEASE_FOLDER)
  const path = join(out, packageName(siteName, now))
  try {
    // The sequence is kept before the package exists: a number skipped costs nothing, a number signed twice does.
    writeLastRecord(folder, held.name, { sequence, cid: packed.cid, validUntil })
    mkdirSync(out, { recursive: true })
    writeFileSync(path, packageOf({ siteName, cid: packed.cid, car: Buffer.concat(parts), bytes, name: held.name, sequence, validUntil, record, sdkVersion: SDK_VERSION, now }))
  } catch (error) {
    io.out(words.findingLine(problem(path, words.cannotWrite(path, (error as Error).message))))
    return 1
  }
  const ignored = ignoreFolders(project.dir, [RELEASE_FOLDER])
  if (ignored.length > 0) io.out(words.initIgnored(ignored))
  io.out(held.created ? words.releaseKeyCreated : words.releaseKeyFound)
  io.out(words.releaseAdded(packed.cid, held.name))
  io.out(words.releasePackage(path))
  io.out('')
  io.out(words.LAUNCH_LINE)
  return 0
}
