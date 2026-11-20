import { afterEach, describe, expect, it } from 'vitest'
import { checkArgs, createOfficialRegistry, OFFICIAL_MODULES } from '@orivon/standards'
import type { StandardModule } from '@orivon/standards'
import { createFakeUse, createTestHost } from '../src/test-host/index.ts'
import type { TestHost, TestHostOptions } from '../src/test-host/index.ts'

type Manifest = TestHostOptions['manifest']
const entry = (extra: Record<string, unknown>): Manifest => ({ integrations: [{ id: 'one', name: 'One', ...extra }] as never })
const NAMES = entry({ type: 'name-resolution', namespaces: ['.acme'], codes: ['NAMES_0_3'] })
const ANSWER = { ownerDefault: null, records: [], provenance: { by: 'Acme', proven: false } }

const hosts: TestHost[] = []
const start = (options: Partial<TestHostOptions> & { manifest: Manifest }): TestHost => {
  const t = createTestHost({ entryId: 'one', ...options })
  hosts.push(t)
  return t
}
afterEach(() => {
  for (const t of hosts.splice(0)) t.close()
})

const refusal = (call: () => unknown): { code?: unknown, message?: string, name?: string } => {
  try {
    call()
  } catch (error) {
    return error as { code?: unknown, message?: string }
  }
  return {}
}

describe('the rules of provide, which are the browser\'s', () => {
  it('takes the codes an entry provides: the ones it lists, or the one its type answers', () => {
    expect(() => start({ manifest: NAMES }).host.provide('NAMES_0_3', { resolve: async () => ANSWER })).not.toThrow()
    expect(refusal(() => start({ manifest: entry({ type: 'name-resolution', namespaces: ['.acme'] }) }).host.provide('NAMES_0_3', { resolve: async () => ANSWER })))
      .toMatchObject({ code: 'invalid', message: 'NAMES_0_3 is not a code this integration provides' })
    expect(() => start({ manifest: entry({ type: 'protocol', schemes: ['acme'] }) }).host.provide('PROTOCOL_0_1', { fetch: async () => null })).toThrow(/is not a function this integration provides for PROTOCOL_0_1|lacks/)
  })

  it('lists the codes the entry provides, as its type and codes give them', () => {
    expect(start({ manifest: NAMES }).provides).toEqual(['NAMES_0_3'])
    expect(start({ manifest: entry({ type: 'name-resolution', namespaces: ['.acme'] }) }).provides).toEqual(['NAMES_0_1'])
    expect(start({ manifest: entry({ type: 'protocol', schemes: ['acme'] }) }).provides).toEqual(['PROTOCOL_0_1'])
    expect(start({ manifest: entry({ type: 'data-gathering', entry: 'index.html' }) }).provides).toEqual(['DATA_GATHERING_0_1'])
    expect(start({ manifest: entry({ type: 'data-gathering', endpoint: 'https://example.com' }) }).provides).toEqual([])
    expect(start({ manifest: entry({ type: 'dashboard', entry: 'index.html' }) }).provides).toEqual([])
  })

  it('refuses invalid, with an OrivonError, for every mistake of the call', () => {
    const t = start({ manifest: NAMES })
    const provide = t.host.provide as (code: unknown, implementation: unknown) => void
    const cases: [unknown, unknown, string][] = [
      [7, {}, 'provide takes a standard code'],
      ['NAMES_0_3', null, 'provide takes an object of functions'],
      ['NAMES_0_3', [], 'provide takes an object of functions'],
      ['NAMES_0_3', { resolve: 'x' }, 'resolve is not a function'],
      ['not a code', { resolve: async () => ANSWER }, 'provide takes a standard code'],
      ['NAMES_0_3', {}, 'provide takes between one and 64 functions'],
      ['NAMES_0_3', { resolve: async () => ANSWER, lookup: async () => null }, 'lookup is not a function this integration provides for NAMES_0_3']
    ]
    for (const [code, implementation, message] of cases) expect(refusal(() => { provide(code, implementation) }), message).toMatchObject({ name: 'OrivonError', code: 'invalid', message })
  })

  it('refuses a function the standard defines and the implementation lacks, and a second provide of one code', () => {
    const t = start({ manifest: entry({ type: 'name-resolution', namespaces: ['.acme'], codes: ['NAMES_0_2'] }) })
    expect(refusal(() => { t.host.provide('NAMES_0_2', { resolve: async () => ANSWER }) })).toMatchObject({ code: 'invalid', message: expect.stringMatching(/ is a function of NAMES_0_2 that the implementation lacks$/) as string })
    const module = OFFICIAL_MODULES.find((candidate) => candidate.code === 'NAMES_0_2') as StandardModule
    const all = Object.fromEntries(Object.keys(module.functions).map((name) => [name, async () => ANSWER]))
    t.host.provide('NAMES_0_2', all)
    expect(Object.isFrozen(t.provided['NAMES_0_2'])).toBe(true)
    expect(refusal(() => { t.host.provide('NAMES_0_2', all) })).toMatchObject({ code: 'invalid', message: 'NAMES_0_2 was provided already' })
  })

  it('never takes a code the browser answers itself', () => {
    const t = start({ manifest: entry({ type: 'network-node', codes: ['CRYPTO_ACCESS_0_1'] }) })
    expect(refusal(() => { t.host.provide('CRYPTO_ACCESS_0_1', { supported: async () => true }) })).toMatchObject({ code: 'invalid', message: 'CRYPTO_ACCESS_0_1 is not a code this integration provides' })
  })

  it('takes a code the site defines once its module is given, and says what is missing before', () => {
    const base = OFFICIAL_MODULES.find((candidate) => candidate.code === 'BTC_PRICE_0_1') as StandardModule
    const module = { ...base, code: 'PRICE_0_1@acme.example' } as StandardModule
    const manifest = entry({ type: 'network-node', codes: ['PRICE_0_1@acme.example'] })
    expect(refusal(() => { start({ manifest }).host.provide('PRICE_0_1@acme.example', { price: async () => null }) }).message).toMatch(/needs its module: set createTestHost's siteDir, or give it in modules/)
    const t = start({ manifest, modules: [module] })
    t.host.provide('PRICE_0_1@acme.example', { price: async () => null })
    expect(Object.keys(t.provided)).toEqual(['PRICE_0_1@acme.example'])
    expect(() => start({ manifest, modules: [{ ...module, format: 'nonsense' } as unknown as StandardModule] })).toThrow(/is not a valid module/)
  })
})

describe('the host', () => {
  it('names the entries of the manifest when the one asked for is not there', () => {
    expect(() => createTestHost({ manifest: NAMES, entryId: 'two' })).toThrow('entryId "two" is not in the manifest, which lists: one')
  })

  it('has net only when scripted, provideTunnel only for a tunnel (once) and agent only for an AI agent', async () => {
    const net = { connect: async () => { throw new Error('no') }, servers: ['wss://x.example'] } as never
    expect(start({ manifest: NAMES }).host).not.toHaveProperty('net')
    expect(start({ manifest: NAMES, net }).host.net).toBe(net)
    expect(start({ manifest: NAMES }).host).not.toHaveProperty('provideTunnel')
    expect(start({ manifest: NAMES }).host).not.toHaveProperty('agent')
    const tunnel = start({ manifest: entry({ type: 'tunnel', kinds: ['tcp'] }) })
    const open = async (): Promise<never> => { throw new Error('no') }
    tunnel.host.provideTunnel?.(open)
    expect(tunnel.opener).toBe(open)
    expect(refusal(() => { tunnel.host.provideTunnel?.(open) })).toMatchObject({ code: 'invalid' })
    const bot = start({ manifest: entry({ type: 'ai-agent', panel: 'panel.html' }) })
    expect(await bot.host.agent?.mode()).toBe('manual')
    await bot.host.agent?.plan([{ code: 'NAMES_0_3', fn: 'resolve', why: 'to look a name up' }])
    expect(bot.plans).toEqual([[{ code: 'NAMES_0_3', fn: 'resolve', why: 'to look a name up' }]])
  })

  it('captures console.warn and console.error while live, and puts them back on close', () => {
    const before = [console.warn, console.error]
    const t = start({ manifest: NAMES })
    console.warn('a', 1)
    console.error('b')
    expect(t.logs).toEqual([{ level: 'warn', text: 'a 1' }, { level: 'error', text: 'b' }])
    t.close()
    expect([console.warn, console.error]).toEqual(before)
  })

  it('builds the context the browser hands: depth 1, the deadline asked, a signal close fires, use and progress', () => {
    const t = start({ manifest: NAMES })
    const context = t.context({ deadlineMs: 5_000, now: 1_000 })
    expect(context).toMatchObject({ depth: 1, deadlineAt: 6_000, use: t.host.use })
    expect(context.signal.aborted).toBe(false)
    context.progress('a', 0.5)
    context.progress('b')
    expect(t.progress).toEqual([{ detail: 'a', fraction: 0.5 }, { detail: 'b' }])
    t.close()
    expect(context.signal.aborted).toBe(true)
  })
})

describe('the fake use', () => {
  const registry = createOfficialRegistry()
  const collect = async (source: AsyncIterable<unknown>): Promise<unknown[]> => {
    const seen: unknown[] = []
    for await (const item of source) seen.push(item)
    return seen
  }

  it('holds the arguments of a call to the shape the standard declares, with the reason checkArgs gives', async () => {
    const fake = createFakeUse(registry, { answers: { resolve: ANSWER } })
    const names = await fake.use('NAMES_0_3')
    const spec = registry.lookup('NAMES_0_3')!.functions['resolve']!
    const reason = checkArgs(spec, [7])
    expect(reason.ok).toBe(false)
    await expect(names?.['resolve']?.(7)).rejects.toMatchObject({ code: 'invalid', message: `NAMES_0_3.resolve: ${reason.ok ? '' : reason.reason}` })
    await expect(names?.['resolve']?.()).rejects.toMatchObject({ code: 'invalid', message: 'NAMES_0_3.resolve: takes 1 arguments' })
    expect(fake.calls).toEqual([])
    expect(await names?.['resolve']?.('shop.acme')).toBe(ANSWER)
    expect(fake.calls).toEqual([{ code: 'NAMES_0_3', fn: 'resolve', args: ['shop.acme'] }])
  })

  it('answers what is scripted by CODE.function or function, a value or a function of the arguments, and anything else unavailable', async () => {
    const fake = createFakeUse(registry, { answers: { 'NAMES_0_3.resolve': (name: string) => ({ ...ANSWER, provenance: { by: name, proven: false } }), getBlockHeight: 7 } })
    expect(await (await fake.use('NAMES_0_3'))?.['resolve']?.('a.acme')).toMatchObject({ provenance: { by: 'a.acme' } })
    expect(await (await fake.use('BTC_NET_0_1'))?.['getBlockHeight']?.()).toBe(7)
    await expect((await fake.use('BTC_NET_0_1'))?.['estimateFees']?.()).rejects.toMatchObject({ code: 'unavailable', message: 'BTC_NET_0_1.estimateFees: nothing scripted' })
  })

  it('gives null for a declined code and for one no standard defines, and records every request', async () => {
    const fake = createFakeUse(registry, { decline: ['NAMES_0_3'] })
    expect(await fake.use('NAMES_0_3')).toBeNull()
    expect(await fake.use('NOBODY_0_1')).toBeNull()
    const both = await fake.use(['NAMES_0_3', 'BTC_NET_0_1'], { groups: ['read'] })
    expect(both[0]).toBeNull()
    expect(Object.keys(both[1] ?? {}).sort()).toEqual(['addressActivity', 'code', 'estimateFees', 'getAddressHistory', 'getBlockHeight', 'getOutspend', 'getTransaction', 'getUTXOs'])
    expect(Object.isFrozen(both)).toBe(true)
    expect(fake.uses).toEqual([
      { codes: ['NAMES_0_3'], groups: undefined },
      { codes: ['NOBODY_0_1'], groups: undefined },
      { codes: ['NAMES_0_3', 'BTC_NET_0_1'], groups: ['read'] }
    ])
  })

  it('leaves out the groups only the browser uses, unless asked', async () => {
    const page = await createFakeUse(registry).use('BTC_0_1')
    expect(Object.keys(page ?? {})).not.toContain('swapRefundKey')
    expect(Object.keys(page ?? {})).toContain('getAddresses')
    const internal = await createFakeUse(registry, { browserOnly: true }).use('BTC_0_1')
    expect(Object.keys(internal ?? {})).toContain('swapRefundKey')
    expect(await createFakeUse(registry).use('ACCOUNT_0_1')).toBeNull()
  })

  it('refuses a malformed code, too many codes and options that are not an object, as the browser does', async () => {
    const { use } = createFakeUse(registry)
    await expect(use('not a code')).rejects.toMatchObject({ code: 'invalid', message: 'not a code is not a standard code' })
    await expect(use(Array.from({ length: 9 }, () => 'NAMES_0_3'))).rejects.toMatchObject({ code: 'invalid', message: 'at most 8 codes in one call' })
    await expect(use('NAMES_0_3', 5 as never)).rejects.toMatchObject({ code: 'invalid', message: 'options must be an object' })
    await expect(use('NAMES_0_3', { groups: 'resolve' as never })).rejects.toMatchObject({ code: 'invalid', message: 'groups must be a list of strings' })
  })

  it('gives a function that streams its CodeStream at once: the scripted items in order, then the final value', async () => {
    const final = { stopReason: 'end', usage: { inputTokens: 1, outputTokens: 2 } }
    const items = [{ type: 'text', text: 'he' }, { type: 'text', text: 'llo' }]
    const generated = createFakeUse(registry, { answers: { respond: async function * () { yield * items; return final } } })
    const request = { input: [{ role: 'user', parts: [{ type: 'text', text: 'hi' }] }] }
    const stream = (await generated.use('LLM_0_1'))?.['respond']?.(request) as AsyncIterable<unknown> & { result: Promise<unknown> }
    const seen: unknown[] = []
    for await (const item of stream) seen.push(item)
    expect(seen).toEqual(items)
    expect(await stream.result).toEqual(final)
    const listed = createFakeUse(registry, { answers: { respond: items } })
    const second = (await listed.use('LLM_0_1'))?.['respond']?.(request) as AsyncIterable<unknown>
    expect((await collect(second))).toEqual(items)
    const unscripted = (await createFakeUse(registry).use('LLM_0_1'))?.['respond']?.(request) as AsyncIterable<unknown> & { result: Promise<unknown> }
    await expect(collect(unscripted)).rejects.toMatchObject({ code: 'unavailable' })
    await expect(unscripted.result).rejects.toMatchObject({ code: 'unavailable' })
  })
})
