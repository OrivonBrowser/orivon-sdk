import { afterEach, describe, expect, it } from 'vitest'
import { LIMITS } from '@orivon/contracts'
import { createTestHost } from '../src/test-host/index.ts'
import type { TestHost, TestHostOptions } from '../src/test-host/index.ts'

type Manifest = TestHostOptions['manifest']
const entry = (extra: Record<string, unknown>): Manifest => ({ integrations: [{ id: 'one', name: 'One', ...extra }] as never })
const NAMES = entry({ type: 'name-resolution', namespaces: ['.acme'], codes: ['NAMES_0_3'] })
const KEEPER = entry({ type: 'name-resolution', namespaces: ['.acme'], codes: ['NAMES_0_3'], capabilities: { secrets: {} } })

const hosts: TestHost[] = []
const start = (options: Partial<TestHostOptions> & { manifest: Manifest }): TestHost => {
  const t = createTestHost({ entryId: 'one', ...options })
  hosts.push(t)
  return t
}
afterEach(() => {
  for (const t of hosts.splice(0)) t.close()
})

const rejection = async (work: Promise<unknown>): Promise<{ code?: unknown }> => work.then(() => ({}), (error: unknown) => error as { code?: unknown })

describe('condition, the integration\'s own words about how it is doing', () => {
  it('holds a report under its id, cleared without words, its words one plain line of at most 80 characters', () => {
    const t = start({ manifest: NAMES })
    t.host.condition('vaults', 'the vault server does not answer')
    t.host.condition('keys', `line\none‮ ${'x'.repeat(100)}`, { standing: true })
    expect(t.conditions).toEqual({
      vaults: { words: 'the vault server does not answer', standing: false },
      keys: { words: `line one ${'x'.repeat(70)}…`, standing: true }
    })
    t.host.condition('vaults')
    expect(Object.keys(t.conditions)).toEqual(['keys'])
  })

  it('drops a report that breaks a rule, and never throws: an id outside the grammar, a fifth id, words that clean to nothing', () => {
    const t = start({ manifest: NAMES })
    for (const id of ['Vaults', '1x', 'a'.repeat(33), 7]) t.host.condition(id as string, 'words')
    t.host.condition('blank', ' ‎ ')
    expect(t.conditions).toEqual({})
    for (const id of ['a', 'b', 'c', 'd', 'e']) t.host.condition(id, id)
    expect(Object.keys(t.conditions)).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('the errors a function throws to say why it ends', () => {
  it('makes a refusal invalid, a limit limit, and unavailable and unsent unavailable, with the words the asker reads', () => {
    const t = start({ manifest: NAMES })
    expect(t.host.refusal('the explorer rejected it', 'rejected by the explorer')).toMatchObject({ name: 'OrivonError', code: 'invalid', message: 'the explorer rejected it', words: 'One: rejected by the explorer' })
    expect(t.host.limit('this site keeps as much as it may')).toMatchObject({ code: 'limit', message: 'this site keeps as much as it may' })
    expect(t.host.limit('full')).not.toHaveProperty('words')
    expect(t.host.unavailable('the node is syncing')).toMatchObject({ code: 'unavailable', words: 'One: the node is syncing' })
    expect(t.host.unsent('nothing was sent')).toMatchObject({ code: 'unavailable', words: 'One: nothing was sent' })
  })

  it('never throws: a reason that is not text is empty, and words that are not text or clean to nothing leave the browser\'s own', () => {
    const t = start({ manifest: NAMES })
    expect(t.host.refusal(7 as never)).toMatchObject({ code: 'invalid', message: '' })
    expect(t.host.unavailable(7 as never)).not.toHaveProperty('words')
    expect(t.host.unavailable('\u0007')).not.toHaveProperty('words')
  })
})

describe('onForget, the spaces and sites the browser retired', () => {
  it('tells every handler what forget is given, waits for a promise, and skips a two-argument handler when only site ids are named', async () => {
    const t = start({ manifest: NAMES })
    const told: unknown[] = []
    t.host.onForget(async (partitions, cleared) => { told.push(['two', partitions, cleared]) })
    t.host.onForget(async (partitions, cleared, siteIds) => { told.push(['three', partitions, cleared, siteIds]) })
    await t.forget(['p1'], false, ['s1'])
    await t.forget([], false, ['s2'])
    expect(told).toEqual([['two', ['p1'], false], ['three', ['p1'], false, ['s1']], ['three', [], false, ['s2']]])
  })
})

describe('secrets, sealed for this integration alone', () => {
  it('opens what it sealed, and refuses bytes it did not seal and a plaintext past the limit', async () => {
    const t = start({ manifest: KEEPER })
    expect(await t.host.secrets.available()).toBe(true)
    const sealed = await t.host.secrets.encrypt(new TextEncoder().encode('seed'))
    expect(new TextDecoder().decode(await t.host.secrets.decrypt(sealed))).toBe('seed')
    const other = start({ manifest: KEEPER })
    expect(await rejection(other.host.secrets.decrypt(sealed))).toMatchObject({ code: 'invalid' })
    expect(await rejection(t.host.secrets.decrypt(sealed.slice(1)))).toMatchObject({ code: 'invalid' })
    expect(await rejection(t.host.secrets.encrypt(new Uint8Array(LIMITS.secretBytes + 1)))).toMatchObject({ code: 'limit' })
  })

  it('is unavailable and refuses denied for an entry that declares no secrets, which holds no grant to them', async () => {
    const t = start({ manifest: NAMES })
    expect(await t.host.secrets.available()).toBe(false)
    expect(await rejection(t.host.secrets.encrypt(new Uint8Array(1)))).toMatchObject({ code: 'denied' })
    expect(await rejection(t.host.secrets.decrypt(new Uint8Array(40)))).toMatchObject({ code: 'denied' })
  })
})

describe('the router port and the context\'s new members', () => {
  it('has router only when scripted, as net', () => {
    const router = { open: async () => ({ state: 'off' as const }), close: async () => {} }
    expect(start({ manifest: NAMES }).host).not.toHaveProperty('router')
    expect(start({ manifest: NAMES, router }).host.router).toBe(router)
  })

  it('records a proof the call gives, drops one with a block that is no whole number or after the call ended, and carries what the call is given', () => {
    const t = start({ manifest: NAMES })
    const ended = new AbortController()
    const context = t.context({ proof: 'with', partition: 'space-1', siteId: 'site-1', row: { id: 'row-1', own: 'ipfs' } })
    expect(context).toMatchObject({ proof: 'with', partition: 'space-1', siteId: 'site-1', row: { id: 'row-1', own: 'ipfs' } })
    context.prove(12)
    context.prove()
    context.prove(-1)
    context.prove(1.5)
    const late = t.context({ signal: ended.signal })
    ended.abort()
    late.prove(3)
    expect(t.proofs).toEqual([{ block: 12 }, {}])
    expect(t.context()).not.toHaveProperty('proof')
  })
})
