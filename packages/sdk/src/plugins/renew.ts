// A plugin's program that an older orivon-shim rewrote ahead, rewritten once more by the one this site is built on: a page that
// starts it takes the bytes as they are, so what the host has learnt since of a program's memory reaches it here or not at all.
// The plugin has told its SHA-256 to its page, its modules and its lists by then, so the new one takes its place in each.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join } from 'node:path'
import { hint } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { linuxSite } from '../linux/parts.ts'
import { MAX_ASSET_BYTES } from '../synced/bundle-hash.ts'
import * as words from '../words.ts'
import type { EarlyProgram } from './types.ts'

const SOURCE = 'SOURCE.txt'
/** Where a program's folder says what was done to it: the first of these that it has. */
const PAPERS = [SOURCE, 'THIRD-PARTY-NOTICES', 'THIRD-PARTY-NOTICES.txt']
/** A program told in pieces as well, each with a SHA-256 of its own, which no replacing of the whole's puts right. */
const IN_PIECES = '"sums"'

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')
const shimVersion = (): string => (JSON.parse(readFileSync(createRequire(import.meta.url).resolve('orivon-shim/package.json'), 'utf8')) as { version: string }).version

/** What one plugin's `build` gave, by path, with its package and its scratch folder. */
export interface Renewable {
  name: string
  files: Map<string, Buffer>
  early: EarlyProgram | undefined
  dir: string
  scratch: string
}

const scratchFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true, recursive: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name))

/** The scripts and pages of a package, without those of its own dependencies: one that has the SHA-256 written in it cannot be told the new one. */
const codeOf = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : codeOf(join(dir, entry.name))
    return entry.isFile() && /\.(?:[cm]?[jt]s|html?)$/.test(entry.name) ? [join(dir, entry.name)] : []
  })

/** Kept by SHA-256, so that `start` does each program once. */
const made = new Map<string, Promise<Buffer>>()

async function newest (bytes: Buffer, sum: string): Promise<Buffer> {
  const now = made.get(sum) ?? linuxSite().renew(bytes).then((ready) => (ready === bytes ? bytes : Buffer.from(ready.buffer, ready.byteOffset, ready.byteLength)))
  made.set(sum, now)
  return await now
}

/**
 * Rewrites each program of `plugin` that gains by it, in `files`, and answers what `early` is then. Left as it is: a program
 * whose SHA-256 the package's SOURCE.txt names, since that text says where the source of those very bytes is, one whose
 * SHA-256 is told where a new one cannot be put, and one for which a file would change that is itself told by its SHA-256.
 */
export async function renewPrograms (plugin: Renewable): Promise<{ early: EarlyProgram | undefined, findings: Finding[] }> {
  const { files } = plugin
  let { early } = plugin
  const findings: Finding[] = []
  const papers = [...files].filter(([path]) => basename(path) === SOURCE).map(([, bytes]) => bytes)
  const ofPackage = join(plugin.dir, SOURCE)
  if (existsSync(ofPackage)) papers.push(readFileSync(ofPackage))
  for (const [path, bytes] of [...files]) {
    if (!path.endsWith('.wasm')) continue
    const old = sha256(bytes)
    const ready = await newest(bytes, old)
    if (ready.equals(bytes) || ready.length > MAX_ASSET_BYTES || papers.some((text) => text.includes(old))) continue
    const named = [...files].filter(([other, text]) => !other.endsWith('.wasm') && text.includes(old))
    const inScratch = scratchFiles(plugin.scratch).map((file) => [file, readFileSync(file)] as const).filter(([, text]) => text.includes(old))
    if ([...named, ...inScratch].some(([, text]) => text.includes(IN_PIECES)) || codeOf(plugin.dir).some((file) => readFileSync(file).includes(old))) continue
    const paper = PAPERS.map((name) => join(dirname(path), name).replaceAll('\\', '/')).find((name) => files.has(name))
    const changing = new Map([...named, ...(paper === undefined ? [] : [[paper, files.get(paper) as Buffer] as const])])
    const sums = [...changing.values()].map(sha256)
    if ([...files.values(), ...inScratch.map(([, text]) => text)].some((text) => sums.some((one) => text.includes(one)))) continue
    const sum = sha256(ready)
    const renamed = (text: Buffer): Buffer => Buffer.from(text.toString('latin1').replaceAll(old, sum), 'latin1')
    for (const [other, text] of named) files.set(other, renamed(text))
    for (const [file, text] of inScratch) writeFileSync(file, renamed(text))
    if (early !== undefined) early = JSON.parse(JSON.stringify(early).replaceAll(old, sum)) as EarlyProgram
    files.set(path, ready)
    if (paper !== undefined) files.set(paper, Buffer.concat([files.get(paper) as Buffer, Buffer.from(words.renewedSource(basename(path), old, sum, shimVersion()))]))
    findings.push(hint(plugin.name, words.pluginRenewed(path)))
  }
  return { early, findings }
}
