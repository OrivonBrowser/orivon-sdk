import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { OFFICIAL_MODULES } from '@orivon/standards'
import { moduleHash } from '../src/module-hash.ts'
import * as words from '../src/words.ts'
import { BASE_MANIFEST, MANIFEST } from './bundle-fixtures.ts'
import { project, run } from './bundle-support.ts'

const DDOC = '.well-known/orivon-ddoc.json'
const NO_ENV = {}
const CODE = 'ACME_PRICE_0_1@acme.eth'
const WRONG = '0'.repeat(64)

const standard = (hash?: string): object => ({ type: 'standard', id: 'acme-price', name: 'Acme price', code: CODE, module: 'standards/price.json', ...(hash === undefined ? {} : { hash }) })
const OFFICIAL = OFFICIAL_MODULES.find((module) => module.code === 'BTC_PRICE_0_1')
const moduleFile = (code = CODE): string => `${JSON.stringify({ ...OFFICIAL, code })}\n`
const manifestOf = (...integrations: object[]): object => ({ ...BASE_MANIFEST, integrations })
const read = (root: string, path: string): string => readFileSync(join(root, 'site', path), 'utf8')
const hashOf = (root: string, path: string): string => moduleHash(readFileSync(join(root, 'site', path)))

describe('hash writes the hash of each integration\'s module', () => {
  it('puts a stale hash right, and --check names the entry until it has', async () => {
    const root = project({ 'index.html': 'x', 'standards/price.json': moduleFile() }, manifestOf(standard(WRONG)))
    const right = hashOf(root, 'standards/price.json')
    expect(await run(root, NO_ENV, 'hash', '--check')).toEqual({
      code: 1,
      out: [`problem ${MANIFEST}: ${words.assetsStale}`, `problem ${MANIFEST}: ${words.hashDiffers('integrations[0]', 'standards/price.json', right)}`, `problem ${DDOC}: ${words.ddocMissing}`],
      err: []
    })
    const ran = await run(root, NO_ENV, 'hash')
    expect(ran.code).toBe(0)
    expect(ran.out.slice(0, 2)).toEqual([words.hashWrote(`site/${MANIFEST}`), words.hashWrote(`site/${DDOC}`)])
    expect((JSON.parse(read(root, MANIFEST)) as { integrations: { hash: string }[] }).integrations[0]?.hash).toBe(right)
    expect((await run(root, NO_ENV, 'hash', '--check')).code).toBe(0)
  })

  it('adds the hash an entry lacks, and --check says it is missing', async () => {
    const root = project({ 'index.html': 'x', 'standards/price.json': moduleFile() }, manifestOf(standard()))
    const right = hashOf(root, 'standards/price.json')
    const checked = await run(root, NO_ENV, 'hash', '--check')
    expect(checked.out).toContain(`problem ${MANIFEST}: ${words.hashMissing('integrations[0]', 'standards/price.json')}`)
    expect((await run(root, NO_ENV, 'hash')).code).toBe(0)
    expect(read(root, MANIFEST)).toContain(`"module": "standards/price.json",\n      "hash": "${right}"`)
    expect((await run(root, NO_ENV, 'check')).out.at(-2)).toMatch(/ 0 problems, /)
  })

  it('writes the hash of an extension\'s crx and of a component module, and leaves an entry whose file is missing for check', async () => {
    const root = project({ 'index.html': 'x', 'ext.crx': 'crx bytes', 'c.wasm': 'wasm bytes' }, manifestOf(
      { type: 'extension', id: 'ext', name: 'Ext', crx: 'ext.crx' },
      { type: 'name-resolution', id: 'names', name: 'Names', namespaces: ['.acme'], hosting: 'component', module: 'c.wasm' },
      { ...standard(), module: 'standards/gone.json' }
    ))
    expect((await run(root, NO_ENV, 'hash')).code).toBe(0)
    const written = JSON.parse(read(root, MANIFEST)) as { integrations: { hash?: string }[] }
    expect(written.integrations.map((entry) => entry.hash)).toEqual([hashOf(root, 'ext.crx'), hashOf(root, 'c.wasm'), undefined])
  })

  it('keeps hash --check failing, with the hash named, after a module file is edited', async () => {
    const root = project({ 'index.html': 'x', 'standards/price.json': moduleFile() }, manifestOf(standard(WRONG)))
    await run(root, NO_ENV, 'hash')
    writeFileSync(join(root, 'site', 'standards/price.json'), moduleFile('ACME_PRICE_0_2@acme.eth'))
    const ran = await run(root, NO_ENV, 'hash', '--check')
    expect(ran.code).toBe(1)
    expect(ran.out[0]).toBe(`problem ${MANIFEST}: ${words.hashDiffers('integrations[0]', 'standards/price.json', hashOf(root, 'standards/price.json'))}`)
    expect(ran.out).toHaveLength(2)
  })

  it('has pack refuse a folder whose module hash is stale, naming it', async () => {
    const root = project({ 'index.html': 'x', 'standards/price.json': moduleFile() }, manifestOf(standard(WRONG)))
    await run(root, NO_ENV, 'hash')
    writeFileSync(join(root, 'site', 'standards/price.json'), moduleFile('ACME_PRICE_0_2@acme.eth'))
    const ran = await run(root, NO_ENV, 'pack')
    expect(ran.code).toBe(1)
    expect(ran.out[0]).toContain('integrations[0].hash is not the SHA-256 of')
    expect(ran.out.at(-1)).toBe(`problem ${MANIFEST}: ${words.packNeedsHash}`)
  })
})

describe('the hash line', () => {
  it('counts the bytes of the bundle: the manifest as written, the entry and every asset', async () => {
    const root = project({ 'index.html': '12345', 'a.js': '1234567' })
    const ran = await run(root, NO_ENV, 'hash')
    const manifestBytes = readFileSync(join(root, 'site', MANIFEST)).length
    expect(ran.out.at(-1)).toMatch(new RegExp(` · 3 files · ${String(manifestBytes + 5 + 7)} bytes$`))
  })
})
