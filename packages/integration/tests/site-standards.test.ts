import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Integration } from '@orivon/contracts'
import { OFFICIAL_MODULES } from '@orivon/standards'
import type { StandardModule } from '@orivon/standards'
import { createTestHost, readStandardModule, siteStandards } from '../src/test-host/index.ts'

const CODE = 'PRICE_0_1@acme.example'
const base = OFFICIAL_MODULES.find((candidate) => candidate.code === 'BTC_PRICE_0_1') as StandardModule
const textOf = (code: string): string => JSON.stringify({ ...base, code })
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
const standard = (fields: Record<string, unknown> = {}): Integration => ({ type: 'standard', id: 'price-standard', name: 'Price', code: CODE, module: 'price.json', hash: '0'.repeat(64), ...fields }) as unknown as Integration
const node = { type: 'network-node', id: 'price', name: 'Price', codes: [CODE], entry: 'price.html' } as unknown as Integration

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })
function site (files: Record<string, string>): string {
  const folder = mkdtempSync(join(tmpdir(), 'orivon-integration-test-'))
  folders.push(folder)
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(folder, path, '..'), { recursive: true })
    writeFileSync(join(folder, path), content)
  }
  return folder
}

describe('readStandardModule', () => {
  it('returns the module when it is valid and of the code the entry declares', () => {
    expect(readStandardModule('price.json', CODE, bytes(textOf(CODE)))).toMatchObject({ module: { code: CODE } })
  })

  it('refuses a module of another code in the browser\'s words', () => {
    expect(readStandardModule('price.json', CODE, bytes(textOf('PRICE_0_2@acme.example')))).toEqual({ refusal: 'price.json defines PRICE_0_2@acme.example, and the site declared PRICE_0_1@acme.example.' })
  })

  it('refuses a file that is no module, text that is not JSON and bytes that are not UTF-8, naming the file', () => {
    for (const content of [bytes('{"format": "nonsense"}'), bytes('not json'), new Uint8Array([0xff, 0xfe, 0x7b])]) {
      expect(readStandardModule('price.json', CODE, content)).toEqual({ refusal: expect.stringMatching(/^price\.json is not a valid standard: /) as string })
    }
  })
})

describe('siteStandards', () => {
  const read = (files: Record<string, string>) => (path: string): Uint8Array | undefined => (files[path] === undefined ? undefined : bytes(files[path]))

  it('holds the modules of the standard entries, and says which entries the browser would refuse', () => {
    const other = standard({ id: 'other', code: 'OTHER_0_1@acme.example', module: 'other.json' })
    const found = siteStandards([standard(), node, other], read({ 'price.json': textOf(CODE), 'other.json': textOf('ELSE_0_1@acme.example') }))
    expect(found.modules.map((module) => module.code)).toEqual([CODE])
    expect(found.refusals).toEqual([{ id: 'other', refusal: 'other.json defines ELSE_0_1@acme.example, and the site declared OTHER_0_1@acme.example.' }])
  })

  it('leaves a file that is not there, a malformed entry and a code the browser holds already to the browser', () => {
    const held = standard({ id: 'held', code: 'BTC_PRICE_0_1', module: 'held.json' })
    const malformed = { type: 'standard', id: 'broken', name: 'B' } as unknown as Integration
    expect(siteStandards([standard(), malformed, held], read({ 'held.json': JSON.stringify(base) }))).toEqual({ modules: [], refusals: [] })
  })
})

describe('createTestHost with siteDir', () => {
  const manifest = { integrations: [standard(), node] }

  it('holds the module of the site\'s own standard, so its code needs no modules', () => {
    const folder = site({ 'price.json': textOf(CODE) })
    const t = createTestHost({ manifest, entryId: 'price', siteDir: folder })
    t.host.provide(CODE, { price: async () => null })
    expect(Object.keys(t.provided)).toEqual([CODE])
    t.close()
  })

  it('reads a path written with percent escapes, and lets a module in modules replace the folder\'s of the same code', () => {
    const folder = site({ 'a b.json': textOf(CODE) })
    const replaced = { ...base, code: CODE, title: 'Replaced' } as StandardModule
    const t = createTestHost({ manifest: { integrations: [standard({ module: 'a%20b.json' }), node] }, entryId: 'price', siteDir: folder, modules: [replaced] })
    expect(t.registry.lookup(CODE)?.title).toBe('Replaced')
    t.close()
  })

  it('throws the browser\'s words for a module it refuses, and holds nothing when a file is not there', () => {
    expect(() => createTestHost({ manifest, entryId: 'price', siteDir: site({ 'price.json': textOf('PRICE_0_2@acme.example') }) })).toThrow('price.json defines PRICE_0_2@acme.example, and the site declared PRICE_0_1@acme.example.')
    const t = createTestHost({ manifest, entryId: 'price', siteDir: site({}) })
    expect(t.registry.lookup(CODE)).toBeNull()
    t.close()
  })
})
