// SOURCE.json: which Orivon commit the copies came from and the hash of every
// copied file, as Orivon had it and as it is written here. It is what
// check:synced reads, so its key order and bytes are fixed.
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

export interface SourceFile {
  repository: string
  commit: string
  orivonVersion: string
  syncedAt: string
  files: Record<string, SourceEntry>
  generated: Record<string, string>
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

/** Top-level keys in a fixed order, file paths sorted, two-space indent and a final newline. */
export function serializeSourceFile (source: SourceFile): string {
  const files: Record<string, SourceEntry> = {}
  for (const path of sortedKeys(source.files)) {
    const entry = source.files[path] as SourceEntry
    files[path] = { from: entry.from, upstream: entry.upstream, here: entry.here }
  }
  const generated: Record<string, string> = {}
  for (const path of sortedKeys(source.generated)) generated[path] = source.generated[path] as string
  const ordered = { repository: source.repository, commit: source.commit, orivonVersion: source.orivonVersion, syncedAt: source.syncedAt, files, generated }
  return `${JSON.stringify(ordered, null, 2)}\n`
}

function isRecord (value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The parsed file, or one sentence saying what is wrong with it. */
export function parseSourceFile (text: string): { source: SourceFile } | { problem: string } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { problem: 'is not valid JSON' }
  }
  if (!isRecord(data)) return { problem: 'is not a JSON object' }
  for (const key of ['repository', 'commit', 'orivonVersion', 'syncedAt']) {
    if (typeof data[key] !== 'string') return { problem: `needs a string "${key}"` }
  }
  if (!isRecord(data['files']) || !isRecord(data['generated'])) return { problem: 'needs "files" and "generated" objects' }
  const files: Record<string, SourceEntry> = {}
  for (const [path, entry] of Object.entries(data['files'])) {
    if (!isRecord(entry) || typeof entry['from'] !== 'string' || typeof entry['upstream'] !== 'string' || typeof entry['here'] !== 'string') {
      return { problem: `"files" entry "${path}" needs "from", "upstream" and "here" strings` }
    }
    if (!HASH.test(entry['upstream']) || !HASH.test(entry['here'])) return { problem: `"files" entry "${path}" needs sha256:<64 hex> hashes` }
    files[path] = { from: entry['from'], upstream: entry['upstream'], here: entry['here'] }
  }
  const generated: Record<string, string> = {}
  for (const [path, hash] of Object.entries(data['generated'])) {
    if (typeof hash !== 'string' || !HASH.test(hash)) return { problem: `"generated" entry "${path}" needs a sha256:<64 hex> hash` }
    generated[path] = hash
  }
  return {
    source: {
      repository: data['repository'] as string,
      commit: data['commit'] as string,
      orivonVersion: data['orivonVersion'] as string,
      syncedAt: data['syncedAt'] as string,
      files,
      generated
    }
  }
}

/** The file's text at `root`, or undefined when there is none. */
export async function readSourceText (root: string): Promise<string | undefined> {
  return readFile(join(root, SOURCE_FILE), 'utf8').catch(() => undefined)
}

/** The repository paths SOURCE.json lists, copies and generated files alike; none when it is missing or unreadable, which check:synced reports. */
export async function recordedPaths (root: string): Promise<Set<string>> {
  const text = await readSourceText(root)
  const parsed = text === undefined ? undefined : parseSourceFile(text)
  return new Set(parsed !== undefined && 'source' in parsed ? [...Object.keys(parsed.source.files), ...Object.keys(parsed.source.generated)] : [])
}
