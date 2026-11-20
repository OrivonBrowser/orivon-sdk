import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { isEngineFirstNamespace } from '../src/engine-first.ts'
import { REAL } from './support.ts'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const read = (path: string): { dependencies: Record<string, string> } => JSON.parse(readFileSync(`${ROOT}${path}`, 'utf8')) as { dependencies: Record<string, string> }

describe('isEngineFirstNamespace', () => {
  it('is true for "*" and for the top-level domains ICANN delegates, the ones the internet\'s DNS answers', () => {
    for (const namespace of ['*', '.box', '.com', '.onion', '.xyz', '.xn--p1ai', '.org']) expect(isEngineFirstNamespace(namespace), namespace).toBe(true)
  })

  it('is false for a name no DNS root answers, and for text that is no namespace', () => {
    for (const namespace of ['.eth', '.wallet', '.crypto', '.x', '.acme', 'box', 'com', '', '.']) expect(isEngineFirstNamespace(namespace), namespace).toBe(false)
  })
})

describe('the public suffix list', () => {
  it('is the package at the version the synced Orivon pins, so the SDK answers as the browser does', () => {
    expect(REAL.publicSuffixList?.package).toBe('tldts')
    expect(read('packages/sdk/package.json').dependencies[REAL.publicSuffixList?.package ?? '']).toBe(REAL.publicSuffixList?.version)
  })
})
