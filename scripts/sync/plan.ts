// From the files archived at a commit to the files to write, with no I/O: the
// manifest's entries expanded, their transforms applied, the result hashed.
import { basename, dirname } from 'node:path'
import { entriesOf, globPattern, isGlob, packageOf, plainTarget } from './manifest.ts'
import type { SyncEntry, SyncSource } from './manifest.ts'
import { isCodeFile, purityViolations } from './purity.ts'
import type { Violation } from './purity.ts'
import { sha256 } from './source-file.ts'
import { SyncError } from './sync-error.ts'
import { applyTransforms } from './transform.ts'

export interface PlannedFile {
  from: string
  to: string
  package: string | undefined
  upstream: Buffer
  here: Buffer
  upstreamHash: string
  hereHash: string
}

/** The paths to ask `git archive` of the checkout of `source` for: the directory of each glob, the file of each plain entry. */
export function archivePaths (manifest: readonly SyncEntry[], source: SyncSource = 'orivon'): string[] {
  return [...new Set(entriesOf(manifest, source).map((entry) => (isGlob(entry.from) ? dirname(entry.from) : entry.from)))]
}

const CHECKOUTS = { orivon: 'Orivon', store: 'Store site', docs: 'docs checkout' } as const
const checkoutOf = (entry: SyncEntry): string => CHECKOUTS[entry.source ?? 'orivon']

function expandEntry (entry: SyncEntry, files: ReadonlyMap<string, Buffer>, commit: string | undefined): { from: string, to: string }[] {
  if (!isGlob(entry.from)) {
    if (!files.has(entry.from)) throw new SyncError(`"${entry.from}" is not in the ${checkoutOf(entry)} commit`)
    if (entry.recordedInput === true && commit === undefined) {
      throw new SyncError(`"${entry.from}" is a recorded input, which lands in a directory named for the commit: the plan needs the commit`)
    }
    return [{ from: entry.from, to: plainTarget(entry, commit ?? '') }]
  }
  const pattern = globPattern(entry.from)
  const directory = dirname(entry.from)
  const matches = [...files.keys()].filter((path) => dirname(path) === directory && pattern.test(basename(path))).sort()
  if (matches.length === 0) throw new SyncError(`"${entry.from}" matches no file in the ${checkoutOf(entry)} commit`)
  return matches.map((from) => ({ from, to: `${entry.to}${basename(from)}` }))
}

function decode (bytes: Buffer, from: string): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new SyncError(`"${from}" is not UTF-8 text, so it cannot take a transform`)
  }
}

/** Every file the manifest copies from `files`, the files of `source` at `commit`, sorted by destination. */
export function buildPlan (files: ReadonlyMap<string, Buffer>, manifest: readonly SyncEntry[], commit?: string, source: SyncSource = 'orivon'): PlannedFile[] {
  const planned = new Map<string, PlannedFile>()
  for (const entry of entriesOf(manifest, source)) {
    for (const { from, to } of expandEntry(entry, files, commit)) {
      const upstream = files.get(from) as Buffer
      const earlier = planned.get(to)
      if (earlier !== undefined) throw new SyncError(`"${from}" and "${earlier.from}" both land on ${to}`)
      const here = entry.transforms.length === 0 ? upstream : Buffer.from(applyTransforms(decode(upstream, from), entry.transforms, { from, to }))
      if (here.includes(13)) {
        throw new SyncError(`${to} would hold a carriage return, and this repository keeps LF (.gitattributes), so its hash would not hold after a commit`)
      }
      planned.set(to, { from, to, package: packageOf(entry), upstream, here, upstreamHash: sha256(upstream), hereHash: sha256(here) })
    }
  }
  return [...planned.values()].sort((a, b) => a.to.localeCompare(b.to))
}

/** The purity breaches of the planned source files, each as it will be written. */
export function planViolations (planned: readonly PlannedFile[]): (Violation & { from: string })[] {
  return planned.flatMap((file) => {
    if (!isCodeFile(file.to) || file.package === undefined) return []
    return purityViolations(file.to, file.here.toString('utf8'), file.package).map((violation) => ({ ...violation, from: file.from }))
  })
}
