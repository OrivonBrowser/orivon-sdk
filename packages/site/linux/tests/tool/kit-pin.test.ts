import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { downloads } from '../../tool/downloads.js'

const sdk = JSON.parse(readFileSync(new URL('../../../../sdk/package.json', import.meta.url), 'utf8')) as { dependencies: Record<string, string> }
const minor = (version: string) => version.split('.').slice(0, 2).join('.')
/**
 * Releases of the host that brought no kit, with the one whose kit programs are still built with. Each was tried first, by the
 * sites `linux-windows.yml` opens. 0.17 is about the views of an Electron app and how a program's memory grows, which the host gives
 * a program of any kit.
 */
const KIT_OF: Readonly<Record<string, string>> = { '0.17': '0.16' }

describe('the compiler kit the package fetches', () => {
  // The host's mends reach a program only when it is built with the kit of the same release.
  test('comes from the release of the host the package runs on', () => {
    const from = /\/v(\d+\.\d+\.\d+)\/$/.exec(downloads().kit?.from ?? '')?.[1] ?? ''
    const host = minor(sdk.dependencies['orivon-shim'] ?? '')
    expect(minor(from)).toBe(KIT_OF[host] ?? host)
  })
  test('is one version, for each computer it runs on', () => {
    const kits = Object.keys(downloads().files).filter((name) => name.startsWith('orivon-wasix-'))
    expect(kits.map((name) => name.split('-')[2])).toHaveLength(3)
    expect(new Set(kits.map((name) => name.split('-')[2])).size).toBe(1)
  })
})
