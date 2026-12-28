// `orivon-sdk pack`: the site folder as the immutable IPFS address the Store lists and the browser installs from, a
// CAR file and its CID, once `hash` has declared the folder. Both are written to `.orivon/`, beside the site, never in it.
import { closeSync, mkdirSync, openSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CommandSpec, Parsed } from '../args.ts'
import { refuseStale } from '../bundle/build-record.ts'
import { prepare, staleFindings } from '../bundle/prepare.ts'
import type { Prepared } from '../bundle/prepare.ts'
import { packFolder } from '../car.ts'
import { checkGate } from '../check-gate.ts'
import type { Packed, PackedFile } from '../car.ts'
import { problem, warning } from '../findings.ts'
import type { Fields, Finding } from '../findings.ts'
import { kuboCid } from '../kubo.ts'
import { STATE_FOLDER } from '../project-settings.ts'
import type { Io } from '../main.ts'
import { CAR_NAME, MANIFEST_PATH } from '../site.ts'
import { SDK_VERSION } from '../version.ts'
import * as words from '../words.ts'

export const spec: CommandSpec = { values: ['config'], switches: ['kubo'] }

/** The `id` and the `version` name the CAR file, so both must be there and fit in a file name. */
function nameProblems (manifest: Fields): Finding[] {
  const found: Finding[] = []
  for (const field of ['id', 'version']) {
    const value = manifest[field]
    if (value === undefined) found.push(problem(MANIFEST_PATH, words.required(field)))
    else if (typeof value !== 'string') found.push(problem(MANIFEST_PATH, words.mustBeString(field, value)))
  }
  const { id, version } = manifest
  const fits = typeof id === 'string' && typeof version === 'string' && CAR_NAME.test(id) && CAR_NAME.test(version)
  if (found.length === 0 && !fits) found.push(problem(MANIFEST_PATH, words.packName(String(id), String(version))))
  return found
}

/** What stops `pack`, and `release`, before it packs: a folder `hash` has not declared as it stands, an id and version that cannot name a file, or a problem `check` finds. */
export async function refusals (prepared: Prepared, command: string = 'orivon-sdk pack'): Promise<Finding[]> {
  if (prepared.stale.length > 0) return [...staleFindings(prepared), problem(MANIFEST_PATH, words.packNeedsHash)]
  const named = nameProblems(prepared.manifest)
  return named.length > 0 ? named : checkGate(prepared, command)
}

/** Kubo's word on the CID: the line to print when it agrees, a warning when it is not there, the problem when it differs or fails. */
function kuboFinding (files: readonly PackedFile[], env: NodeJS.ProcessEnv, ours: string): { line?: string, finding?: Finding } {
  const kubo = kuboCid(files, env)
  if ('failed' in kubo) return { finding: problem(MANIFEST_PATH, words.kuboFailed(kubo.failed)) }
  if ('missing' in kubo) return { finding: warning(MANIFEST_PATH, words.kuboMissing) }
  if (kubo.cid !== ours) return { finding: problem(MANIFEST_PATH, words.kuboDiffers(kubo.cid, ours)) }
  return { line: words.kuboAgrees(kubo.cid) }
}

/** The CAR of `packed` at `path`, which is there only once it is whole. */
async function writeCar (packed: Packed, path: string): Promise<{ blocks: number, bytes: number }> {
  const unfinished = `${path}.part`
  try {
    const open = openSync(unfinished, 'w')
    let written: { blocks: number, bytes: number }
    try {
      written = await packed.writeCar((part) => { writeFileSync(open, part) })
    } finally {
      closeSync(open)
    }
    renameSync(unfinished, path)
    return written
  } finally {
    rmSync(unfinished, { force: true })
  }
}

export async function run (parsed: Parsed, io: Io): Promise<number> {
  if (refuseStale(io, parsed.values['config'])) return 1
  const { findings, prepared } = await prepare(io.cwd, parsed.values['config'])
  const refused = prepared === undefined ? findings : await refusals(prepared)
  if (prepared === undefined || refused.length > 0) {
    for (const finding of refused) io.out(words.findingLine(finding))
    return 1
  }
  const { declaration, project, manifest } = prepared
  const packed = await packFolder(declaration.files)
  const lines = [words.packCid(packed.cid), words.packPkgHash(declaration.bundleHash)]
  if (parsed.switches.has('kubo')) {
    const { line, finding } = kuboFinding(declaration.files, io.env, packed.cid)
    if (finding !== undefined) io.out(words.findingLine(finding))
    if (finding?.level === 'problem') return 1
    if (line !== undefined) lines.push(line)
  }
  const car = `${STATE_FOLDER}/${String(manifest['id'])}-${String(manifest['version'])}.car`
  const bytes = declaration.files.reduce((total, file) => total + file.size, 0)
  let written: { blocks: number, bytes: number }
  try {
    mkdirSync(project.stateDir, { recursive: true })
    written = await writeCar(packed, join(project.dir, car))
    const summary = { cid: packed.cid, car, bundleHash: declaration.bundleHash, files: declaration.files.length, bytes, sdk: SDK_VERSION }
    writeFileSync(join(project.stateDir, words.PACK_FILE), `${JSON.stringify(summary, null, 2)}\n`)
  } catch (error) {
    io.out(words.findingLine(problem(car, words.cannotWrite(car, (error as Error).message))))
    return 1
  }
  io.out(words.packCarLine(car, declaration.files.length, written.blocks, written.bytes))
  for (const line of lines) io.out(line)
  io.out(words.KEEP_REMINDER)
  return 0
}
