// SOURCE.json: which Orivon commit the copies came from and the hash of every
// copied file, as Orivon had it and as it is written here; and, when the Store
// site's listing reader or the documentation pages are copied too, the same for
// their commits. It is what check:synced reads, so its key order and bytes are fixed.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const SOURCE_FILE = 'SOURCE.json'
export const REPOSITORY = 'https://github.com/OrivonBrowser/orivon-mvp'

export interface SourceEntry {
  from: string
  upstream: string
  here: string
}

/** What a source other than Orivon is recorded as: one commit of its own checkout and the copies made from it. */
export interface PinnedSource {
  /** The public repository the commit is in, or null until the source has one. */
  repository: string | null
  commit: string
  /** Whether the commit is reachable from the public main of the Store checkout's public remote, as the checkout knew it when the sync ran. */
  published: boolean
  files: Record<string, SourceEntry>
}

/** The Store site's listing reader, copied from one commit of the Store site. */
export type StoreSource = PinnedSource

/** The documentation pages the conformance tests read, copied from one commit of the docs checkout. */
export type DocsSource = PinnedSource

/** What SOURCE.json says while the Store site has no public repository to name. */
export const STORE_REPOSITORY_NOTE = 'The Store site has no public repository yet: repository is filled in when it has one, at release.'

/** What SOURCE.json says while the documentation has no public repository to name. */
export const DOCS_REPOSITORY_NOTE = 'The documentation has no public repository named here yet: repository is filled in when it has one, at release.'

export interface SourceFile {
  repository: string
  commit: string
  /** The version of the exact `v*` tag at the commit, or null when the commit is no release. */
  orivonVersion: string | null
  /** Whether the commit is reachable from the public repository's main, as the checkout knew it when the sync ran. */
  published: boolean
  syncedAt: string
  files: Record<string, SourceEntry>
  generated: Record<string, string>
  store?: StoreSource
  docs?: DocsSource
}

const HASH = /^sha256:[0-9a-f]{64}$/

export function sha256 (bytes: Uint8Array | string): string {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`
}

export function shortSha (commit: string): string {
  return commit.slice(0, 9)
}

function sortedKeys<T> (record: Record<string, T>): string[] {
  return Object.keys(record).sort()
}

function orderedEntries (files: Record<string, SourceEntry>): Record<string, SourceEntry> {
  const ordered: Record<string, SourceEntry> = {}
  for (const path of sortedKeys(files)) {
    const entry = files[path] as SourceEntry
    ordered[path] = { from: entry.from, upstream: entry.upstream, here: entry.here }
  }
  return ordered
}

/** Top-level keys in a fixed order, file paths sorted, two-space indent and a final newline. */
export function serializeSourceFile (source: SourceFile): string {
  const generated: Record<string, string> = {}
  for (const path of sortedKeys(source.generated)) generated[path] = source.generated[path] as string
  const pinned = (name: 'store' | 'docs', note: string): object => {
    const record = source[name]
    if (record === undefined) return {}
    return { [name]: { repository: record.repository, ...(record.repository === null ? { note } : {}), commit: record.commit, published: record.published, files: orderedEntries(record.files) } }
  }
  const ordered = { repository: source.repository, commit: source.commit, orivonVersion: source.orivonVersion, published: source.published, syncedAt: source.syncedAt, files: orderedEntries(source.files), generated, ...pinned('store', STORE_REPOSITORY_NOTE), ...pinned('docs', DOCS_REPOSITORY_NOTE) }
  return `${JSON.stringify(ordered, null, 2)}\n`
}

function isRecord (value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The entries of a "files" object, or one sentence saying what is wrong with it. */
function parseEntries (value: unknown, where: string): Record<string, SourceEntry> | string {
  const files: Record<string, SourceEntry> = {}
  for (const [path, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!isRecord(entry) || typeof entry['from'] !== 'string' || typeof entry['upstream'] !== 'string' || typeof entry['here'] !== 'string') {
      return `"${where}" entry "${path}" needs "from", "upstream" and "here" strings`
    }
    if (!HASH.test(entry['upstream']) || !HASH.test(entry['here'])) return `"${where}" entry "${path}" needs sha256:<64 hex> hashes`
    files[path] = { from: entry['from'], upstream: entry['upstream'], here: entry['here'] }
  }
  return files
}

/** A record of a source other than Orivon: `name` is its key, `owner` what its sentences call the checkout. */
function parsePinned (value: unknown, name: string, owner: string): PinnedSource | string {
  if (!isRecord(value)) return `"${name}" is not an object`
  if (typeof value['repository'] !== 'string' && value['repository'] !== null) return `"${name}" needs "repository" to be a string, or null while ${owner} has no public repository`
  if (typeof value['commit'] !== 'string') return `"${name}" needs a string "commit"`
  if (typeof value['published'] !== 'boolean') return `"${name}" needs a boolean "published"`
  if (!isRecord(value['files'])) return `"${name}" needs a "files" object`
  const files = parseEntries(value['files'], `${name}.files`)
  return typeof files === 'string' ? files : { repository: value['repository'], commit: value['commit'], published: value['published'], files }
}

export interface ParseOptions {
  /** A record with no `published` field reads as unpublished: the sync rewrites such a file instead of refusing it. */
  assumeUnpublished?: boolean
}

/** The parsed file, or one sentence saying what is wrong with it. */
export function parseSourceFile (text: string, options: ParseOptions = {}): { source: SourceFile } | { problem: string } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { problem: 'is not valid JSON' }
  }
  if (!isRecord(data)) return { problem: 'is not a JSON object' }
  for (const key of ['repository', 'commit', 'syncedAt']) {
    if (typeof data[key] !== 'string') return { problem: `needs a string "${key}"` }
  }
  if (typeof data['orivonVersion'] !== 'string' && data['orivonVersion'] !== null) return { problem: 'needs "orivonVersion" to be a string, or null for a commit that is no release' }
  const published = data['published'] ?? (options.assumeUnpublished === true ? false : undefined)
  if (typeof published !== 'boolean') return { problem: 'needs a boolean "published"' }
  if (!isRecord(data['files']) || !isRecord(data['generated'])) return { problem: 'needs "files" and "generated" objects' }
  const files = parseEntries(data['files'], 'files')
  if (typeof files === 'string') return { problem: files }
  const generated: Record<string, string> = {}
  for (const [path, hash] of Object.entries(data['generated'])) {
    if (typeof hash !== 'string' || !HASH.test(hash)) return { problem: `"generated" entry "${path}" needs a sha256:<64 hex> hash` }
    generated[path] = hash
  }
  const store = data['store'] === undefined ? undefined : parsePinned(data['store'], 'store', 'the Store site')
  if (typeof store === 'string') return { problem: store }
  const docs = data['docs'] === undefined ? undefined : parsePinned(data['docs'], 'docs', 'the docs checkout')
  if (typeof docs === 'string') return { problem: docs }
  return {
    source: {
      repository: data['repository'] as string,
      commit: data['commit'] as string,
      orivonVersion: data['orivonVersion'] as string | null,
      published,
      syncedAt: data['syncedAt'] as string,
      files,
      generated,
      ...(store === undefined ? {} : { store }),
      ...(docs === undefined ? {} : { docs })
    }
  }
}

/** The file's text at `root`, or undefined when there is none. */
export async function readSourceText (root: string): Promise<string | undefined> {
  return readFile(join(root, SOURCE_FILE), 'utf8').catch(() => undefined)
}

/** The repository paths SOURCE.json lists, the copies of Orivon, of the Store site and of the docs checkout and the generated files alike; none when it is missing or unreadable, which check:synced reports. */
export async function recordedPaths (root: string): Promise<Set<string>> {
  const text = await readSourceText(root)
  const parsed = text === undefined ? undefined : parseSourceFile(text)
  return new Set(parsed !== undefined && 'source' in parsed ? [...Object.keys(parsed.source.files), ...Object.keys(parsed.source.store?.files ?? {}), ...Object.keys(parsed.source.docs?.files ?? {}), ...Object.keys(parsed.source.generated)] : [])
}
