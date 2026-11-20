import { describe, expect, it } from 'vitest'
import { COMPAT_FILE, parseCompat } from './gen-compat.ts'
import { generate, publicSuffixPackage } from './generate.ts'
import { ENGINE_RULE_SOURCE, PUBLIC_SUFFIX_VERSION, orivonTree } from './orivon-fixture.ts'
import { buildPlan } from './plan.ts'
import { MANIFEST } from './manifest.ts'
import { SyncError } from './sync-error.ts'

const COMMIT = 'd'.repeat(40)
const META = { commit: COMMIT, orivonVersion: null, published: false, syncedAt: '2026-05-05T00:00:00.000Z' }
const plannedFor = (commit: string): Map<string, Buffer> => new Map(buildPlan(new Map(Object.entries(orivonTree()).map(([path, text]): [string, Buffer] => [path, Buffer.from(text)])), MANIFEST, commit).map((file) => [file.to, file.here]))
const planned = plannedFor(COMMIT)

const compatOf = (files: ReturnType<typeof generate>): ReturnType<typeof parseCompat> => parseCompat(files.find((file) => file.path === COMPAT_FILE)?.text ?? '')

describe('publicSuffixPackage', () => {
  it('names the package the recorded engine rule asks', () => {
    expect(publicSuffixPackage(planned, COMMIT)).toBe('tldts')
  })

  it('stops when the rule was not recorded for the commit, or has changed shape', () => {
    expect(() => publicSuffixPackage(new Map(), COMMIT)).toThrow(SyncError)
    const changed = new Map(planned)
    const path = [...changed.keys()].find((key) => key.endsWith('/reserved.ts') && key.includes(COMMIT.slice(0, 9)))
    expect(path).toBeDefined()
    changed.set(path as string, Buffer.from(ENGINE_RULE_SOURCE.replace('.isIcann === true', '.isIcann')))
    expect(() => publicSuffixPackage(changed, COMMIT)).toThrow('isEngineFirstNamespace is no longer')
  })
})

describe('generate and the version of the public suffix package', () => {
  it('records the version the sync read in Orivon', () => {
    const [entry] = compatOf(generate(planned, { ...META, publicSuffixVersion: PUBLIC_SUFFIX_VERSION }, undefined))
    expect(entry?.publicSuffixList).toEqual({ package: 'tldts', version: PUBLIC_SUFFIX_VERSION })
  })

  it('keeps the version the entry of the commit already holds when no checkout was read, as a check from the repository alone does', () => {
    const first = generate(planned, { ...META, publicSuffixVersion: '7.0.1' }, undefined)
    const again = generate(planned, META, first.find((file) => file.path === COMPAT_FILE)?.text)
    expect(compatOf(again)[0]?.publicSuffixList?.version).toBe('7.0.1')
  })

  it('stops, saying to run the sync with a checkout, when it has neither the version from Orivon nor a held entry', () => {
    expect(() => generate(planned, META, undefined)).toThrow('does not say which version of its public suffix package Orivon pins')
    const elsewhere = 'e'.repeat(40)
    const other = generate(plannedFor(elsewhere), { ...META, commit: elsewhere, publicSuffixVersion: '7.0.1' }, undefined)
    expect(() => generate(planned, META, other.find((file) => file.path === COMPAT_FILE)?.text)).toThrow(SyncError)
  })
})
