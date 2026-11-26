import { afterEach, describe, expect, it } from 'vitest'
import { createFakeOrivon } from '../src/testing/index.ts'

const undo: Array<() => void> = []
afterEach(() => {
  for (const restore of undo.splice(0).reverse()) restore()
})
const asGlobal = (): { orivon?: unknown } => globalThis as { orivon?: unknown }

const ANSWER = { ownerDefault: null, records: [], provenance: { by: 'Acme', proven: false } }

describe('createFakeOrivon', () => {
  it('stands the object on the global the page reads, and puts back what was there', () => {
    const before = { version: 0, kept: true }
    asGlobal().orivon = before
    try {
      const fake = createFakeOrivon()
      const restore = fake.install()
      expect(asGlobal().orivon).toBe(fake.orivon)
      restore()
      expect(asGlobal().orivon).toBe(before)
    } finally {
      delete asGlobal().orivon
    }
    expect('orivon' in globalThis).toBe(false)
  })

  it('removes the global for an absent browser, and puts it back too', () => {
    asGlobal().orivon = { version: 0 }
    try {
      const fake = createFakeOrivon({ state: 'absent' })
      expect(fake.orivon).toBeUndefined()
      const restore = fake.install()
      expect('orivon' in globalThis).toBe(false)
      restore()
      expect(asGlobal().orivon).toEqual({ version: 0 })
    } finally {
      delete asGlobal().orivon
    }
  })

  it('has the shape of the real surface: a numeric version and every namespace, app and site being one object', () => {
    const { orivon } = createFakeOrivon()
    expect(orivon).toBeDefined()
    expect(typeof orivon?.version).toBe('number')
    expect(orivon?.site).toBe(orivon?.app)
    for (const name of ['app', 'fs', 'id', 'net', 'secrets', 'trust', 'web'] as const) expect(typeof orivon?.[name], name).toBe('object')
    for (const name of ['manifest', 'grants', 'requestGrant', 'onOpenUrl', 'requestSchemeHandler', 'isSchemeHandler'] as const) expect(typeof orivon?.app[name], name).toBe('function')
    expect(typeof orivon?.use).toBe('function')
    expect(typeof orivon?.fs.readFile).toBe('function')
  })

  it('answers what it does not model with unavailable, so a page that tries a feature learns it is not scripted', async () => {
    const { orivon } = createFakeOrivon()
    await expect(orivon?.fs.readFile('x')).rejects.toMatchObject({ name: 'OrivonError', code: 'unavailable' })
    await expect(orivon?.id.publicKey({ curve: 'ed25519' } as never)).rejects.toMatchObject({ code: 'unavailable' })
  })

  it('plays registered: the manifest it is given, the grants it is given, and a grant when a request is accepted', async () => {
    const manifest = { orivonApiVersion: 0, id: 'com.acme.shop', name: 'Shop', version: '1.0.0', entry: 'index.html', capabilities: {} } as const
    const fake = createFakeOrivon({ manifest, grants: [{ capability: 'fs' }] })
    expect(await fake.orivon?.app.manifest()).toBe(manifest)
    expect((await fake.orivon?.app.grants())?.map((grant) => grant.capability)).toEqual(['fs'])
    expect(await fake.orivon?.app.requestGrant({ capability: 'id' })).toBe(true)
    expect(fake.grants.map((grant) => grant.capability)).toEqual(['fs', 'id'])
    expect(fake.grants.every((grant) => grant.id !== '' && grant.origin.startsWith('https://'))).toBe(true)
    expect(new Set(fake.grants.map((grant) => grant.id)).size).toBe(2)
  })

  it('decides a request from the option: decline, or a function of the request', async () => {
    const declining = createFakeOrivon({ answerRequests: 'decline' })
    expect(await declining.orivon?.app.requestGrant({ capability: 'fs' })).toBe(false)
    expect(declining.grants).toEqual([])
    const choosing = createFakeOrivon({ answerRequests: (request) => request.capability === 'id' })
    expect(await choosing.orivon?.app.requestGrant({ capability: 'fs' })).toBe(false)
    expect(await choosing.orivon?.app.requestGrant({ capability: 'id' })).toBe(true)
  })

  it('plays unregistered as the browser does: the manifest is an internal error, the grants are empty, a request is false', async () => {
    const { orivon } = createFakeOrivon({ state: 'unregistered', grants: [{ capability: 'fs' }] })
    const failure = await orivon?.app.manifest().catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(Error)
    expect(failure).toMatchObject({ name: 'OrivonError', code: 'internal', message: 'no manifest registered for this origin' })
    expect(await orivon?.app.grants()).toEqual([])
    expect(await orivon?.app.requestGrant({ capability: 'fs' })).toBe(false)
  })

  it('plays refused as the fail-closed surface does: the same shape, every call a plain-object denial, the link listener a throw', async () => {
    const { orivon } = createFakeOrivon({ state: 'refused' })
    const failure = await orivon?.app.manifest().catch((error: unknown) => error)
    expect(failure).not.toBeInstanceOf(Error)
    expect(failure).toMatchObject({ name: 'OrivonError', code: 'denied' })
    await expect(orivon?.app.grants()).rejects.toMatchObject({ code: 'denied' })
    await expect(orivon?.use('NAMES_0_3')).rejects.toMatchObject({ code: 'denied' })
    await expect(orivon?.fs.readFile('x')).rejects.toMatchObject({ code: 'denied' })
    expect(() => orivon?.app.onOpenUrl(() => undefined)).toThrow(expect.objectContaining({ code: 'denied' }) as never)
  })

  it('queues a link until a listener registers and hands it to the first, as the browser does', () => {
    const fake = createFakeOrivon()
    fake.open('web+x://early')
    const seen: string[] = []
    const stop = fake.orivon?.app.onOpenUrl((url) => seen.push(url))
    expect(seen).toEqual(['web+x://early'])
    fake.open('web+x://later')
    expect(seen).toEqual(['web+x://early', 'web+x://later'])
    stop?.()
    expect(fake.openUrlListeners).toBe(0)
    fake.open('web+x://held')
    fake.orivon?.app.onOpenUrl((url) => seen.push(url))
    expect(seen.at(-1)).toBe('web+x://held')
  })

  it('treats the same function registered twice as one listener, as the browser does', () => {
    const fake = createFakeOrivon()
    const listener = (): void => undefined
    const first = fake.orivon?.app.onOpenUrl(listener)
    fake.orivon?.app.onOpenUrl(listener)
    expect(fake.openUrlListeners).toBe(1)
    expect(fake.openUrlRegistrations).toBe(2)
    first?.()
    expect(fake.openUrlListeners).toBe(0)
  })

  it('delivers links only to a registered site', () => {
    const fake = createFakeOrivon({ state: 'unregistered' })
    const seen: string[] = []
    fake.orivon?.app.onOpenUrl((url) => seen.push(url))
    fake.open('web+x://a')
    expect(seen).toEqual([])
  })

  it('records the calls the page made to the app part', async () => {
    const fake = createFakeOrivon()
    await fake.orivon?.app.manifest()
    await fake.orivon?.app.grants()
    await fake.orivon?.app.requestGrant({ capability: 'fs' })
    fake.orivon?.app.onOpenUrl(() => undefined)
    expect(fake.appCalls).toEqual(['app.manifest', 'app.grants', 'app.requestGrant', 'app.onOpenUrl'])
  })

  it('answers use from the fake of the integration package: scripted answers, declined codes, a record of each request', async () => {
    const fake = createFakeOrivon({ answers: { 'NAMES_0_3.resolve': ANSWER }, decline: ['BTC_0_1'] })
    const names = await fake.orivon?.use('NAMES_0_3')
    expect(await names?.['resolve']?.('shop.acme')).toBe(ANSWER)
    expect(await fake.orivon?.use('BTC_0_1')).toBeNull()
    expect(fake.uses.map((request) => request.codes)).toEqual([['NAMES_0_3'], ['BTC_0_1']])
    expect(fake.handleCalls).toEqual([{ code: 'NAMES_0_3', fn: 'resolve', args: ['shop.acme'] }])
    await expect(names?.['resolve']?.(7)).rejects.toMatchObject({ code: 'invalid' })
  })
})
