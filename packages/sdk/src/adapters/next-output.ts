// What `withOrivon` sets so that Next.js writes fewer chunks: a Web3site is fetched a file at a time, each a round trip and a hash
// to check. Turbopack, the bundler `next build` runs by default, weighs a request against the bytes a page might load twice, and
// `experimental.turbopackChunking` sets the weights: measured on Next.js 16.5.1, these five together cut the scripts of the
// template's page from seven to five, the bytes the same, where any one alone changed nothing. The setting is added where the
// configuration has none of its own, and on a Next.js that takes it (16.5 and later); under `next build --webpack` Next does not
// read it.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { isFields } from '../findings.ts'
import type { Fields } from '../findings.ts'

/** Turbopack's weights for few files: a request costs a megabyte, a chunk under a megabyte is merged, up to four, with no limit on its size. */
export const FEWER_CHUNKS: Readonly<Record<string, number>> = { requestCost: 1_000_000, minChunkSize: 1_000_000, maxMergeChunkSize: 4_000_000, maxChunkSize: 0, maxChunkCountPerGroup: 1 }
/** The first Next.js whose configuration has `experimental.turbopackChunking` with these keys, as major and minor. */
export const FIRST_NEXT: readonly [number, number] = [16, 5]

/** The version of the Next.js installed for the project at `dir`, or undefined when none is found. */
export function nextVersionOf (dir: string): string | undefined {
  try {
    const manifest: unknown = JSON.parse(readFileSync(createRequire(join(dir, 'package.json')).resolve('next/package.json'), 'utf8'))
    return isFields(manifest) && typeof manifest['version'] === 'string' ? manifest['version'] : undefined
  } catch {
    return undefined
  }
}

const takes = (version: string): boolean => {
  const [major = 0, minor = 0] = version.split('.').map((part) => Number.parseInt(part, 10))
  return major > FIRST_NEXT[0] || (major === FIRST_NEXT[0] && minor >= FIRST_NEXT[1])
}

/** What a configuration `written` gets for fewer chunks on the Next.js `version`: its `experimental` with the weights added, or nothing to change. */
export function fewerChunks (written: Fields, version: string | undefined): { experimental?: Fields } {
  const own = isFields(written['experimental']) ? written['experimental'] : {}
  if (version === undefined || !takes(version) || own['turbopackChunking'] !== undefined) return {}
  return { experimental: { ...own, turbopackChunking: { ...FEWER_CHUNKS } } }
}
