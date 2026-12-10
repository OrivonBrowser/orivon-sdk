// What `hash` and `pack` start from: the project, its site folder and that folder's declaration.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { findTarget, loadCompat, manifestBytesLimit } from '../compat.ts'
import { isFields, problem } from '../findings.ts'
import type { Fields, Finding } from '../findings.ts'
import { readManifest } from '../manifest-read.ts'
import { projectAt, siteOf } from '../project.ts'
import type { Project, ProjectSite } from '../project.ts'
import { DDOC_PATH, MANIFEST_PATH, diskSite } from '../site.ts'
import * as words from '../words.ts'
import { declareSite } from './declare.ts'
import type { Declaration } from './declare.ts'

export interface Prepared {
  project: Project
  site: ProjectSite
  siteDir: string
  manifest: Fields
  /** The manifest bytes on disk that `declaration` was made from: `writeStale` writes only while disk still holds them. */
  read: Buffer
  declaration: Declaration
  stale: string[]
}

export interface Preparation {
  /** Every one a problem; empty exactly when `prepared` is there. */
  findings: Finding[]
  prepared?: Prepared
}

/** The project at `path` (or in `cwd`), its site folder read and declared; nothing is written. */
export async function prepare (cwd: string, path?: string): Promise<Preparation> {
  const loaded = projectAt(cwd, path)
  const { project } = loaded
  if (project === undefined) return { findings: loaded.findings.filter((found) => found.level === 'problem') }
  const located = siteOf(project, loaded.shown)
  if (located.site === undefined) return { findings: located.findings }
  const siteDir = located.site.dir
  const site = diskSite(siteDir)
  const read = readManifest(site, located.site.name)
  const bytes = site.read(MANIFEST_PATH)
  if (!isFields(read.manifest) || bytes === undefined) return { findings: read.problems }
  const declared = await declareSite(siteDir, read.manifest, bytes)
  if (declared.declaration === undefined) return { findings: declared.findings }
  const target = findTarget(loadCompat(), project.settings.orivon)
  const limit = target === undefined ? undefined : manifestBytesLimit(target)
  if (limit !== undefined && declared.declaration.manifest.length > limit) return { findings: [problem(MANIFEST_PATH, words.manifestTooBig(declared.declaration.manifest.length, limit))] }
  return { findings: [], prepared: { project, site: located.site, siteDir, manifest: read.manifest, read: bytes, declaration: declared.declaration, stale: declared.stale } }
}

/** One problem for each declared file that disk does not hold as declared, and for the manifest one for each member `hash` would write. */
export function staleFindings (prepared: Prepared): Finding[] {
  const { assetsChanged, hashesChanged } = prepared.declaration
  return prepared.stale.flatMap((file): Finding[] => {
    if (file !== MANIFEST_PATH) return [problem(file, existsSync(join(prepared.siteDir, DDOC_PATH)) ? words.ddocStale : words.ddocMissing)]
    const hashes = hashesChanged.map((one) => problem(file, one.missing ? words.hashMissing(one.at, one.file) : words.hashDiffers(one.at, one.file, one.hash)))
    return assetsChanged || hashes.length === 0 ? [problem(file, words.assetsStale), ...hashes] : hashes
  })
}

export interface WriteSeams {
  /** Runs after the folder was read and before disk is read again: the instant a test lets an edit land. */
  beforeCheck?: () => void
}

export interface Written {
  /** The paths written, each from the project's root. */
  files: string[]
  /** The manifest on disk is no longer the one the declaration was made from, so nothing was written. */
  raced: boolean
}

function manifestOnDisk (prepared: Prepared): Buffer | undefined {
  try {
    return readFileSync(join(prepared.siteDir, MANIFEST_PATH))
  } catch {
    return undefined
  }
}

/**
 * Writes the manifest and the ddoc where disk differs from the declaration. The manifest is read again right before
 * the first write: an edit made since the folder was read is the developer's and is never overwritten, and nothing is
 * written, because both files were declared from the manifest that is gone.
 */
export function writeStale (prepared: Prepared, seams: WriteSeams = {}): Written {
  const files = [MANIFEST_PATH, DDOC_PATH].filter((file) => prepared.stale.includes(file))
  if (files.length === 0) return { files, raced: false }
  seams.beforeCheck?.()
  if (manifestOnDisk(prepared)?.equals(prepared.read) !== true) return { files: [], raced: true }
  for (const file of files) writeFileSync(join(prepared.siteDir, file), file === MANIFEST_PATH ? prepared.declaration.manifest : prepared.declaration.ddoc)
  return { files: files.map((file) => `${prepared.site.name}/${file}`), raced: false }
}

/** How often a folder is read again after an edit of the manifest raced the write, before the command gives up. */
export const ATTEMPTS = 5

/** `prepare` and `writeStale` in one step, run again whenever an edit of the manifest raced the write; `written` names the paths written, and a write that fails is a finding. */
export async function prepareAndWrite (cwd: string, path?: string, seams: WriteSeams = {}): Promise<Preparation & { written: string[] }> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const preparation = await prepare(cwd, path)
    if (preparation.prepared === undefined) return { ...preparation, written: [] }
    let done: Written
    try {
      done = writeStale(preparation.prepared, seams)
    } catch (error) {
      return { findings: [problem(MANIFEST_PATH, words.cannotWrite(preparation.prepared.siteDir, (error as Error).message))], written: [] }
    }
    if (!done.raced) return { ...preparation, written: done.files }
  }
  return { findings: [problem(MANIFEST_PATH, words.manifestKeepsChanging(ATTEMPTS))], written: [] }
}
