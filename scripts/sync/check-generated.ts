// check:synced's half for the generated files: each one must be what its
// generator writes from the synced files and the recorded Orivon sources, and
// must hash to what SOURCE.json says. Nothing here needs an Orivon checkout
// except the tag, which `--against` looks up again.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { walkTree } from '../lib.ts'
import type { Problem } from '../lib.ts'
import { COMPAT_FILE, parseCompat } from './gen-compat.ts'
import { OFFICIAL_DIR } from './gen-code-types.ts'
import { generate, GENERATED_FILES } from './generate.ts'
import type { GeneratedFile } from './generate.ts'
import { COMPAT_INPUTS_DIR } from './manifest.ts'
import { SOURCE_FILE, sha256, shortSha } from './source-file.ts'
import type { SourceFile } from './source-file.ts'
import { SyncError } from './sync-error.ts'

const RESYNC = 'run npm run sync -- <orivon checkout> --commit <sha>'

async function readBytes (root: string, path: string): Promise<Buffer | undefined> {
  return readFile(join(root, path)).catch(() => undefined)
}

/** Every file the generators read, from where the sync put them: the official modules, the contracts, the browser's synced files and the recorded sources of the commit. */
async function inputsOnDisk (root: string, commit: string): Promise<Map<string, Buffer>> {
  const directories = [OFFICIAL_DIR, 'packages/contracts/src/', 'packages/sdk/src/synced/', `${COMPAT_INPUTS_DIR}${shortSha(commit)}/`]
  const files = new Map<string, Buffer>()
  for (const directory of directories) {
    for (const file of (await walkTree(join(root, directory))).files) {
      const bytes = await readBytes(root, `${directory}${file}`)
      if (bytes !== undefined) files.set(`${directory}${file}`, bytes)
    }
  }
  return files
}

/** Whether compat.json holds an entry for `commit`. */
function hasEntry (compat: string, commit: string): boolean {
  try {
    return parseCompat(compat).some((entry) => entry.commit === commit)
  } catch {
    return false
  }
}

function differences (generated: readonly GeneratedFile[], disk: ReadonlyMap<string, Buffer | undefined>, why: string): Problem[] {
  return generated.filter((file) => disk.get(file.path)?.toString('utf8') !== file.text).map((file) => ({ file: file.path, what: why }))
}

async function onDisk (root: string, paths: readonly string[]): Promise<Map<string, Buffer | undefined>> {
  return new Map(await Promise.all(paths.map(async (path): Promise<[string, Buffer | undefined]> => [path, await readBytes(root, path)])))
}

/** The hash and rebuild problems of the generated files, the second only for those whose hash holds. */
export async function generatedProblems (root: string, source: SourceFile): Promise<Problem[]> {
  const disk = await onDisk(root, GENERATED_FILES)
  const problems: Problem[] = []
  const sound: string[] = []
  for (const path of Object.keys(source.generated)) {
    if (!(GENERATED_FILES as readonly string[]).includes(path)) problems.push({ file: SOURCE_FILE, what: `lists "${path}" under "generated", which no generator writes: remove the entry, or ${RESYNC}` })
  }
  for (const path of GENERATED_FILES) {
    const recorded = source.generated[path]
    const bytes = disk.get(path)
    if (recorded === undefined) problems.push({ file: SOURCE_FILE, what: `has no "generated" hash for ${path}: ${RESYNC}` })
    else if (bytes === undefined) problems.push({ file: path, what: `is listed in ${SOURCE_FILE} but missing: restore it from git, or ${RESYNC}` })
    else if (sha256(bytes) !== recorded) problems.push({ file: path, what: `differs from ${SOURCE_FILE}: a generated file is never edited by hand; restore it from git, or ${RESYNC}` })
    else sound.push(path)
  }
  if (sound.length < GENERATED_FILES.length) return problems
  const compat = disk.get(COMPAT_FILE)?.toString('utf8') ?? ''
  if (!hasEntry(compat, source.commit)) return [...problems, { file: COMPAT_FILE, what: `has no entry for ${source.commit}, the commit ${SOURCE_FILE} names: ${RESYNC}` }]
  try {
    const rebuilt = generate(await inputsOnDisk(root, source.commit), { commit: source.commit, orivonVersion: source.orivonVersion, published: source.published, syncedAt: source.syncedAt }, compat)
    return [...problems, ...differences(rebuilt, disk, `is not what the generator writes from the synced files and the recorded Orivon sources: ${RESYNC}`)]
  } catch (error) {
    if (!(error instanceof SyncError)) throw error
    return [...problems, { file: COMPAT_FILE, what: `cannot be rebuilt: ${error.message}` }]
  }
}

/** With an Orivon checkout: the generated files rebuilt from the files its commit yields, the version, the published flag and whether Unpacked integrations are there looked up again. */
export async function generatedAgainst (
  root: string,
  source: SourceFile,
  plan: ReadonlyMap<string, Buffer>,
  found: { version: string | null, published: boolean, developerMode: boolean, publicSuffixVersion: string }
): Promise<Problem[]> {
  const disk = await onDisk(root, GENERATED_FILES)
  try {
    const compat = disk.get(COMPAT_FILE)?.toString('utf8')
    const rebuilt = generate(plan, { commit: source.commit, orivonVersion: found.version, published: found.published, syncedAt: source.syncedAt, developerMode: found.developerMode, publicSuffixVersion: found.publicSuffixVersion }, compat)
    const seen = `its Orivon version is ${found.version ?? 'none'}, published ${String(found.published)}, Unpacked integrations ${found.developerMode ? 'present' : 'absent'}, its public suffix package pinned to ${found.publicSuffixVersion}`
    return differences(rebuilt, disk, `is not what the generator writes from ${source.commit} of the Orivon checkout (${seen}): ${RESYNC}`)
  } catch (error) {
    if (!(error instanceof SyncError)) throw error
    return [{ file: COMPAT_FILE, what: `cannot be rebuilt from ${source.commit}: ${error.message}` }]
  }
}
