import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { downloads } from '../../tool/downloads.js'

const sdk = JSON.parse(readFileSync(new URL('../../../../sdk/package.json', import.meta.url), 'utf8')) as { dependencies: Record<string, string> }
const minor = (version: string) => version.split('.').slice(0, 2).join('.')

describe('the compiler kit the package fetches', () => {
  // The host's mends reach a program only when it is built with the kit of the same release.
  test('comes from the release of the host the package runs on', () => {
    const from = /\/v(\d+\.\d+\.\d+)\/$/.exec(downloads().kit?.from ?? '')?.[1] ?? ''
    expect(minor(from)).toBe(minor(sdk.dependencies['orivon-shim'] ?? ''))
  })
  test('is one version, for each computer it runs on', () => {
    const kits = Object.keys(downloads().files).filter((name) => name.startsWith('orivon-wasix-'))
    expect(kits.map((name) => name.split('-')[2])).toHaveLength(3)
    expect(new Set(kits.map((name) => name.split('-')[2])).size).toBe(1)
  })
})
