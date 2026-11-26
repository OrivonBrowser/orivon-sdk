// The manifest source of a project with a `build`: a file of the project, not of the output, that `build` writes into the
// site as `.well-known/orivon.json`. It never lists `assets` (`hash` writes them) and its `$schema` is left out.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sourceNameOf } from './build-record.ts'
import type { Config } from '../config.ts'
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { readManifest } from '../manifest-read.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import { withoutKey } from './json-text.ts'

export interface Source {
  /** How the file is named in a finding: relative to the project. */
  name: string
  /** The bytes as the file holds them, which the record digests. */
  bytes: Buffer
  /** What the entry page is called: the manifest's `entry`, `index.html` when it names none. */
  entry: string
  /** The bytes of the manifest the site holds: the source, minus `$schema`, with its byte order mark if it had one. */
  site: Buffer
}

const BOM = '﻿'
const DEFAULT_ENTRY = 'index.html'

/** The manifest source of the project at `root`, or the findings that say what is wrong with it. */
export function readSource (root: string, config: Config): { source?: Source, findings: Finding[] } {
  const name = sourceNameOf(config)
  let bytes: Buffer
  try {
    bytes = readFileSync(join(root, name))
  } catch {
    return { findings: [problem(name, words.buildSourceMissing)] }
  }
  const read = readManifest({ files: () => [], read: (path) => (path === MANIFEST_PATH ? bytes : undefined) }, name)
  const manifest = read.manifest
  if (read.problems.length > 0 || typeof manifest !== 'object' || manifest === null) return { findings: read.problems.map((found) => problem(name, found.what)) }
  if ('assets' in manifest) return { findings: [problem(name, words.buildSourceAssets)] }
  const text = new TextDecoder('utf-8').decode(bytes)
  const entry = (manifest as { entry?: unknown }).entry
  return {
    source: { name, bytes, entry: typeof entry === 'string' ? entry : DEFAULT_ENTRY, site: Buffer.from(`${bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? BOM : ''}${withoutKey(text, '$schema')}`, 'utf8') },
    findings: []
  }
}
