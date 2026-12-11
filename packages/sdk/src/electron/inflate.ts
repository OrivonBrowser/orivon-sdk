// The files of a page folder an app keeps compressed for its main process to inflate. Such an app registers a scheme handler
// that reads the file it is asked for and, where its name ends in `.br` or `.gz`, answers the inflated bytes: the page asks for
// `en.json.br` and reads JSON. In a tab the page fetches each file itself and no handler stands between, so the build writes
// the inflated bytes where the page asks for them: under the compressed file's own name, which is the address the handler was
// asked. Only an app whose own main process both inflates and handles a scheme gets this, only a file with no plain twin in the
// app's folder (a page that has the plain file asks for that one), and only in the folder the site is staged from: the app's
// own files are not written.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { hint, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Project } from '../project.ts'
import { MAX_ASSET_BYTES } from '../synced/bundle-hash.ts'
import * as words from '../words.ts'
import { ELECTRON_FOLDER } from './app.ts'

const INFLATES = /\b(?:(?:brotliDecompress|gunzip|inflateRaw|inflate|unzip)(?:Sync)?|create(?:BrotliDecompress|Gunzip|InflateRaw|Inflate|Unzip)|DecompressionStream)\b/
const HANDLES = /\bprotocol\s*\.\s*(?:handle|register\w+Protocol|intercept\w+Protocol)\b/
const COMPRESSED = /\.(br|gz)$/

export interface InflateInput {
  project: Project
  /** The folder of the project that is the site, from the project's folder; empty for that folder itself. */
  folder: string
  /** The folder the site is staged from, which holds a copy of that folder. */
  rawDir: string
  /** The source files the main process, the preload and each process were bundled from, absolute. */
  inputs: readonly string[]
}

/** Whether the app's own code, outside `node_modules`, both inflates and handles a scheme. */
function inflatesInHandler (inputs: readonly string[]): boolean {
  let inflates = false
  let handles = false
  for (const file of inputs) {
    if (file.split(sep).includes('node_modules')) continue
    let text: string
    try {
      text = readFileSync(file, 'utf8')
    } catch {
      continue
    }
    inflates ||= INFLATES.test(text)
    handles ||= HANDLES.test(text)
    if (inflates && handles) return true
  }
  return false
}

function bytesOf (path: string): Buffer | undefined {
  try {
    return readFileSync(path)
  } catch {
    return undefined
  }
}

/**
 * Each compressed file of `rawDir` with no plain twin in the app's own folder, written inflated under its own name. One hint at
 * the first of them with their count, and one warning at the first that is named as compressed and does not inflate, which is
 * left as it is.
 */
export function inflatePages (input: InflateInput): Finding[] {
  const { project, folder, rawDir } = input
  if (!inflatesInHandler(input.inputs)) return []
  const own = join(project.dir, folder)
  let files: string[]
  try {
    files = readdirSync(rawDir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && COMPRESSED.test(entry.name))
      .map((entry) => join(entry.parentPath, entry.name).slice(rawDir.length + 1).split(sep).join('/'))
      .filter((file) => !file.startsWith(`${ELECTRON_FOLDER}/`))
      .sort()
  } catch {
    return []
  }
  const inflated: string[] = []
  const failed: string[] = []
  for (const file of files) {
    const packed = bytesOf(join(own, file))
    if (packed === undefined || existsSync(join(own, file.replace(COMPRESSED, '')))) continue
    let bytes: Buffer
    try {
      bytes = file.endsWith('.br') ? brotliDecompressSync(packed, { maxOutputLength: MAX_ASSET_BYTES }) : gunzipSync(packed, { maxOutputLength: MAX_ASSET_BYTES })
    } catch {
      failed.push(file)
      continue
    }
    try {
      if (bytesOf(join(rawDir, file))?.equals(bytes) !== true) writeFileSync(join(rawDir, file), bytes)
      inflated.push(file)
    } catch {
      failed.push(file)
    }
  }
  const shown = (file: string): string => (folder === '' ? file : `${folder}/${file}`)
  return [
    ...(inflated[0] === undefined ? [] : [hint(shown(inflated[0]), words.electronInflated(inflated.length))]),
    ...(failed[0] === undefined ? [] : [warning(shown(failed[0]), words.electronNotInflated(failed.length))])
  ]
}
