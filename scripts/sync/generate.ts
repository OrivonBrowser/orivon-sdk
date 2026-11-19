// Both generated files from the files the sync copied, as bytes in a map keyed
// by repository path. The sync calls it with the plan it is about to write and
// check:synced with what is on disk, so a difference between the two is a
// hand edit and nothing else.
import { COMPAT_INPUTS_DIR } from './manifest.ts'
import { INSTALL_PLAN, MANIFEST_LOADER, RESERVED_NAMES } from './compat-sources.ts'
import { COMPAT_FILE, generateCompat } from './gen-compat.ts'
import { CODES_FILE, generateCodeTypes, OFFICIAL_DIR, parseModule } from './gen-code-types.ts'
import { shortSha } from './source-file.ts'
import { SyncError } from './sync-error.ts'

export const GENERATED_FILES = [CODES_FILE, COMPAT_FILE] as const

const CONTRACTS_DIR = 'packages/contracts/src/'

export interface GeneratedFile {
  path: string
  text: string
}

export interface GenerateMeta {
  commit: string
  orivonVersion: string | null
  published: boolean
  syncedAt: string
}

/** Where the sync records the Orivon source `from` of `commit`, as `COMPAT_INPUTS_DIR` says. */
export function compatInputPath (commit: string, from: string): string {
  return `${COMPAT_INPUTS_DIR}${shortSha(commit)}/${from.split('/').pop() ?? from}`
}

function textsUnder (files: ReadonlyMap<string, Buffer>, directory: string, extension: string): { path: string, text: string }[] {
  return [...files.keys()].filter((path) => path.startsWith(directory) && !path.slice(directory.length).includes('/') && path.endsWith(extension)).sort()
    .map((path) => ({ path, text: (files.get(path) as Buffer).toString('utf8') }))
}

function recorded (files: ReadonlyMap<string, Buffer>, commit: string, from: string): string {
  const bytes = files.get(compatInputPath(commit, from))
  if (bytes === undefined) throw new SyncError(`${compatInputPath(commit, from)} is missing: it is Orivon's ${from} at ${commit}, which the compatibility table is read from; run npm run sync`)
  return bytes.toString('utf8')
}

/** codes.ts and compat.json for `meta.commit`; `previousCompat` is the compat.json now on disk, if any. */
export function generate (files: ReadonlyMap<string, Buffer>, meta: GenerateMeta, previousCompat: string | undefined): GeneratedFile[] {
  const modules = textsUnder(files, OFFICIAL_DIR, '.json').map((file) => parseModule(file.text, file.path))
  if (modules.length === 0) throw new SyncError(`${OFFICIAL_DIR} holds no module: the generators have nothing to read`)
  const compat = generateCompat({
    ...meta,
    contracts: textsUnder(files, CONTRACTS_DIR, '.ts'),
    installPlan: recorded(files, meta.commit, INSTALL_PLAN),
    manifestLoader: recorded(files, meta.commit, MANIFEST_LOADER),
    reservedNames: recorded(files, meta.commit, RESERVED_NAMES),
    officialCodes: modules.map((module) => module.code)
  }, previousCompat)
  return [{ path: CODES_FILE, text: generateCodeTypes(modules) }, { path: COMPAT_FILE, text: compat }]
}
