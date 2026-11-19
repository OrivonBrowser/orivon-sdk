// The sites the bundle specs hash and pack, as data: no test framework here, so a script can write the same folder
// the specs do (that is how the frozen CIDs were computed with Kubo).
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const MANIFEST = '.well-known/orivon.json'

/** `length` bytes that look random and are the same on every run: SHA-256 of a counter, end to end. */
export function deterministicBytes (length: number): Buffer {
  const out = Buffer.alloc(length)
  for (let at = 0, counter = 0; at < length; at += 32, counter += 1) createHash('sha256').update(`orivon-sdk-test-${String(counter)}`).digest().copy(out, at, 0, Math.min(32, length - at))
  return out
}

export const BASE_MANIFEST = {
  orivonApiVersion: 0,
  id: 'com.example.nested',
  name: 'Nested vector',
  version: '2.1.0',
  entry: 'index.html',
  capabilities: {}
}

/** The second frozen fixture: a nested folder, a file that takes two chunks (300 KiB) and an empty file. */
export function nestedFiles (): Record<string, string | Buffer> {
  return {
    'index.html': '<!doctype html>\n<title>Nested vector</title>\n<script type="module" src="js/app.js"></script>\n',
    'css/site.css': 'body { margin: 0 }\n',
    'js/app.js': 'export const answer = 42\n',
    'js/vendor/big.bin': deterministicBytes(300 * 1024),
    'data/empty.txt': ''
  }
}

/** Writes `files` under `root` (parents created) and returns `root`. */
export function writeFiles (root: string, files: Readonly<Record<string, string | Buffer>>): string {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
  return root
}

/** The project folder a spec hashes: `orivon-sdk.json` and a `site/` of `files` beside a manifest that does not list them yet. */
export function writeProject (root: string, files: Readonly<Record<string, string | Buffer>>, manifest: object = BASE_MANIFEST): string {
  writeFiles(root, { 'orivon-sdk.json': '{"sdk": 1}\n' })
  writeFiles(join(root, 'site'), { [MANIFEST]: `${JSON.stringify(manifest, null, 2)}\n`, ...files })
  return root
}
