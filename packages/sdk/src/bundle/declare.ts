// What a site folder declares about itself: the manifest's `assets` list and the `hash` of each integration's module, and
// `.well-known/orivon-ddoc.json`, the bundle hash and every leaf it was built from. All are written from one walk of one folder,
// with the browser's own hash.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isFields, problem } from '../findings.ts'
import type { Fields, Finding } from '../findings.ts'
import { hashedFileKey, moduleHash } from '../module-hash.ts'
import { pathFindings } from '../rules/paths.ts'
import { DDOC_PATH, MANIFEST_PATH, diskSite, fileName } from '../site.ts'
import { bundleTreeFromLeaves, leafPrefix } from '../synced/bundle-hash.ts'
import type { BundleTree, LeafEntry } from '../synced/bundle-hash.ts'
import { MANIFEST_PATH as MANIFEST_LEAF } from '../synced/canonical-path.ts'
import * as words from '../words.ts'
import { withAssets } from './assets-text.ts'
import { withModuleHashes } from './hashes-text.ts'
import type { WantedHash } from './hashes-text.ts'
import { DDOC_LEAF, walkSite } from './walk.ts'
import type { BundleFile } from './walk.ts'

/** An integration whose `hash` is not what its module's file hashes to, or is not there. */
export interface StaleHash {
  /** `integrations[1]`. */
  at: string
  /** The module (or `.crx`) the hash is of, as the entry writes it. */
  file: string
  /** What the hash is to be. */
  hash: string
  /** The entry has no `hash` yet. */
  missing: boolean
}

export interface Declaration {
  /** The manifest and the ddoc as they should be on disk. */
  manifest: Buffer
  ddoc: Buffer
  /** `sha256:<64 hex>`, as the synced bundle hash returns it. */
  bundleHash: string
  /** Every leaf of the bundle: the manifest, the entry and `assets[]`. */
  leaves: number
  /** The bytes of those leaves, the manifest as declared. */
  bytes: number
  /** Whether the manifest's `assets` is not what disk holds. */
  assetsChanged: boolean
  /** The integrations whose `hash` is not what disk holds. */
  hashesChanged: StaleHash[]
  /** The folder's files, the ddoc among them: what the CAR holds. */
  files: BundleFile[]
}

export interface Declared {
  findings: Finding[]
  declaration?: Declaration
  /** The files the declaration would change on disk, as paths in the site folder: the manifest, the ddoc, or both. */
  stale: string[]
}

const BOM = '﻿'

function entryProblems (root: string, manifest: Fields, files: readonly BundleFile[]): Finding[] {
  const entry = manifest['entry']
  if (entry === undefined) return [problem(MANIFEST_PATH, words.required('entry'))]
  const found = pathFindings(diskSite(root), 'entry', entry)
  if (found.length > 0) return found
  return files.some((file) => file.relative === fileName(String(entry))) ? [] : [problem(MANIFEST_PATH, words.entryNotBundled(String(entry)))]
}

/** Every file of the bundle but the manifest, the entry and the ddoc, as the manifest writes it: the canonical path without its `/`. */
function listed (files: readonly BundleFile[], entry: unknown): string[] {
  const entryName = typeof entry === 'string' ? fileName(entry) : undefined
  return files.filter((file) => file.canonical !== MANIFEST_LEAF && file.canonical !== DDOC_LEAF && file.relative !== entryName).map((file) => file.canonical.slice(1))
}

/** A hash to write, with the file it is of and whether the entry already has a `hash`. */
type Wanted = WantedHash & { file: string, had: boolean }

/** The hash of the file each integration names as its module, for each whose file the folder holds: what `check` holds `hash` to. */
function wantedHashes (root: string, manifest: Fields): Wanted[] {
  const site = diskSite(root)
  const integrations = Array.isArray(manifest['integrations']) ? manifest['integrations'] as unknown[] : []
  return integrations.flatMap((raw, index) => {
    if (!isFields(raw)) return []
    const key = hashedFileKey(raw['type'])
    const file = raw[key]
    const bytes = typeof file === 'string' ? site.read(file) : undefined
    return typeof file === 'string' && bytes !== undefined ? [{ index, key, file, hash: moduleHash(bytes), had: raw['hash'] !== undefined }] : []
  })
}

/** One file as a leaf of the bundle. The caller reads a file at a time, so a site larger than the memory is hashed too. */
function leafOf (path: string, content: Buffer): LeafEntry {
  return { path, byteLength: content.length, leaf: `sha256:${createHash('sha256').update(leafPrefix(path, content.length)).update(content).digest('hex')}` }
}

function differs (path: string, wanted: Buffer): boolean {
  try {
    return !readFileSync(path).equals(wanted)
  } catch {
    return true
  }
}

/**
 * The declaration of the folder at `root` whose manifest is `manifest`, read from `bytes`. The manifest is written first
 * in memory because its bytes are a leaf; `stale` names what disk does not hold as declared.
 */
export async function declareSite (root: string, manifest: Fields, bytes: Buffer): Promise<Declared> {
  const walked = walkSite(root)
  const found = [...walked.problems, ...(walked.problems.length === 0 ? entryProblems(root, manifest, walked.files) : [])]
  if (found.length > 0) return { findings: found, stale: [] }
  const text = new TextDecoder('utf-8').decode(bytes)
  const withBom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf
  const listedText = withAssets(text, listed(walked.files, manifest['entry']))
  const wanted = wantedHashes(root, manifest)
  const hashed = withModuleHashes(listedText, wanted)
  const manifestBytes = Buffer.from(`${withBom ? BOM : ''}${hashed.text}`, 'utf8')
  let tree: BundleTree
  let leafBytes = 0
  try {
    const leaves = walked.files.filter((file) => file.canonical !== DDOC_LEAF)
      .map((file) => leafOf(file.canonical, file.canonical === MANIFEST_LEAF ? manifestBytes : readFileSync(file.absolute)))
    leafBytes = leaves.reduce((sum, leaf) => sum + leaf.byteLength, 0)
    tree = await bundleTreeFromLeaves(leaves)
  } catch (error) {
    return { findings: [problem(MANIFEST_PATH, words.bundleRefused((error as Error).message))], stale: [] }
  }
  const ddoc = Buffer.from(`${JSON.stringify({ bundleHash: tree.root, leaves: Object.fromEntries(tree.assets.map((leaf) => [leaf.path, leaf.leaf])) }, null, 2)}\n`, 'utf8')
  const hashesChanged = wanted.filter((one) => hashed.changed.includes(one.index)).map((one): StaleHash => ({ at: `integrations[${String(one.index)}]`, file: one.file, hash: one.hash, missing: !one.had }))
  const declaration: Declaration = { manifest: manifestBytes, ddoc, bundleHash: tree.root, leaves: tree.assets.length, bytes: leafBytes, assetsChanged: listedText !== text, hashesChanged, files: walked.files }
  const stale = [
    ...(differs(join(root, MANIFEST_PATH), manifestBytes) ? [MANIFEST_PATH] : []),
    ...(differs(join(root, DDOC_PATH), ddoc) ? [DDOC_PATH] : [])
  ]
  return { findings: [], declaration, stale }
}
