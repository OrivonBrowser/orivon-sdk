import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeOrivon } from '../src/testing/index.ts'
import type { FakeOrivon, FakeOrivonOptions } from '../src/testing/index.ts'

type Site = typeof import('../src/index.js')

// The module holds state (the links that arrived, the grants snapshot), so each test loads its own copy.
let site: Site
let restore: Array<() => void> = []

beforeEach(async () => {
  vi.resetModules()
  site = await import('../src/index.js')
})

afterEach(() => {
  vi.unstubAllGlobals()
  for (const undo of restore.splice(0).reverse()) undo()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function install (options: FakeOrivonOptions = {}): FakeOrivon {
  const fake = createFakeOrivon(options)
  restore.push(fake.install())
  return fake
}

function stubDocument (): EventTarget & { visibilityState: string } {
  const target = new EventTarget() as EventTarget & { visibilityState: string }
  target.visibilityState = 'visible'
  vi.stubGlobal('document', target)
  return target
}

const withCode = (code: string, extra: Record<string, unknown> = {}): Error => Object.assign(new Error(`failed: ${code}`), { name: 'OrivonError', code, ...extra })

describe('with no window and no orivon', () => {
  it('has imported without touching a global, and every function answers as an absent browser does', async () => {
    expect(typeof window).toBe('undefined')
    expect(site.getOrivon()).toBeNull()
    expect(await site.siteState()).toBe('absent')
    expect(site.grants.get()).toEqual({ loaded: false, grants: [] })
    expect(await site.grants.refresh()).toBe(site.grants.get())
    expect(await site.grants.request({ capability: 'fs' })).toBe(false)
    site.grants.subscribe(() => undefined)()
    site.onOpenUrl(() => undefined)()
    expect(site.explain(undefined).code).toBe('internal')
    expect(await site.retryOnLimit(async () => 5)).toBe(5)
  })
})

describe('getOrivon', () => {
  it('finds the object the browser gave the page, by its numeric version', () => {
    const fake = install()
    expect(site.getOrivon()).toBe(fake.orivon)
  })

  it.each([[{ version: '0' }], [{}], [null], ['orivon'], [() => undefined]])('answers null for %j, which is not what an Orivon tab holds', (value) => {
    vi.stubGlobal('orivon', value)
    expect(site.getOrivon()).toBeNull()
  })
})

describe('isOrivon', () => {
  it('answers false where there is no orivon, and has no window to need', () => {
    expect(typeof window).toBe('undefined')
    expect(site.isOrivon()).toBe(false)
  })

  it('answers true in a tab Orivon gave its object to, and false again once the object is gone', () => {
    install()
    expect(site.isOrivon()).toBe(true)
    restore.pop()?.()
    expect(site.isOrivon()).toBe(false)
  })

  it.each([[{ version: '0' }], [{}], [null], ['orivon'], [() => undefined]])('answers false for %j, which is not what an Orivon tab holds', (value) => {
    vi.stubGlobal('orivon', value)
    expect(site.isOrivon()).toBe(false)
  })
})

describe('siteState', () => {
  it.each(['absent', 'unregistered', 'registered', 'refused'] as const)('reads a %s surface as that state', async (state) => {
    install({ state })
    expect(await site.siteState()).toBe(state)
  })

  it('asks the browser for the manifest once, and nothing else', async () => {
    const fake = install({ state: 'registered' })
    await site.siteState()
    expect(fake.appCalls).toEqual(['app.manifest'])
  })

  it('answers a refusal that arrives as a plain object, which is how the fail-closed surface sends it', async () => {
    vi.stubGlobal('orivon', { version: 0, app: { manifest: () => Promise.reject({ name: 'OrivonError', message: 'orivon: refused', code: 'denied' }) } })
    expect(await site.siteState()).toBe('refused')
  })

  it('rejects with what it cannot place in a state: a timeout, a failure with no code', async () => {
    const timeout = withCode('timeout')
    vi.stubGlobal('orivon', { version: 0, app: { manifest: () => Promise.reject(timeout) } })
    await expect(site.siteState()).rejects.toBe(timeout)
    const odd = new TypeError('nope')
    vi.stubGlobal('orivon', { version: 0, app: { manifest: () => Promise.reject(odd) } })
    await expect(site.siteState()).rejects.toBe(odd)
  })

  it('waits and asks again when the browser says the page is calling too often', async () => {
    vi.useFakeTimers()
    let asked = 0
    vi.stubGlobal('orivon', { version: 0, app: { manifest: async () => { asked += 1; if (asked === 1) throw withCode('limit'); return {} } } })
    const state = site.siteState()
    await vi.advanceTimersByTimeAsync(1000)
    expect(await state).toBe('registered')
    expect(asked).toBe(2)
  })
})

describe('grants', () => {
  it('starts as an empty snapshot that says it is not loaded, and loads on refresh', async () => {
    install({ grants: [{ capability: 'fs' }] })
    const before = site.grants.get()
    expect(before).toEqual({ loaded: false, grants: [] })
    expect(await site.grants.refresh()).toBe(site.grants.get())
    const after = site.grants.get()
    expect(after.loaded).toBe(true)
    expect(after.grants.map((grant) => grant.capability)).toEqual(['fs'])
    expect(Object.isFrozen(after)).toBe(true)
    expect(Object.isFrozen(after.grants)).toBe(true)
  })

  it('keeps the identity of the snapshot across a refresh that changed nothing, and changes it when a grant changes', async () => {
    const fake = install({ grants: [{ capability: 'fs' }] })
    await site.grants.refresh()
    const first = site.grants.get()
    await site.grants.refresh()
    expect(site.grants.get()).toBe(first)
    fake.setGrants([{ capability: 'fs' }, { capability: 'id' }])
    await site.grants.refresh()
    const second = site.grants.get()
    expect(second).not.toBe(first)
    expect(second.grants.map((grant) => grant.capability)).toEqual(['fs', 'id'])
    fake.setGrants([])
    await site.grants.refresh()
    expect(site.grants.get().grants).toEqual([])
    expect(site.grants.get().loaded).toBe(true)
  })

  it('does not tell a listener about a refresh that changed nothing, and tells each listener once about one that did', async () => {
    const fake = install({ grants: [{ capability: 'fs' }] })
    await site.grants.refresh()
    const heard = vi.fn()
    const other = vi.fn()
    const stop = site.grants.subscribe(heard)
    site.grants.subscribe(other)
    await vi.waitFor(() => { expect(fake.appCalls.filter((call) => call === 'app.grants')).toHaveLength(2) })
    expect(heard).not.toHaveBeenCalled()
    fake.setGrants([])
    await site.grants.refresh()
    expect(heard).toHaveBeenCalledTimes(1)
    expect(other).toHaveBeenCalledTimes(1)
    stop()
    fake.setGrants([{ capability: 'id' }])
    await site.grants.refresh()
    expect(heard).toHaveBeenCalledTimes(1)
    expect(other).toHaveBeenCalledTimes(2)
  })

  it('loads the first time somebody subscribes, so a component needs no call of its own', async () => {
    install({ grants: [{ capability: 'fs' }] })
    const heard = vi.fn()
    site.grants.subscribe(heard)
    await vi.waitFor(() => { expect(heard).toHaveBeenCalledTimes(1) })
    expect(site.grants.get().loaded).toBe(true)
  })

  it('does not let a slow answer from an older read overwrite a newer one', async () => {
    const answers: Array<(value: unknown[]) => void> = []
    vi.stubGlobal('orivon', { version: 0, app: { grants: () => new Promise<unknown[]>((resolve) => { answers.push(resolve) }) } })
    const older = site.grants.refresh()
    const newer = site.grants.refresh()
    answers[1]?.([{ id: 'g1', origin: 'https://a.test', capability: 'fs', patterns: [], grantedAt: 1 }])
    await newer
    answers[0]?.([])
    await older
    expect(site.grants.get().grants.map((grant) => grant.capability)).toEqual(['fs'])
  })

  it('rejects a refresh that failed, keeps the snapshot it had, and swallows the failure of the reads it starts itself', async () => {
    const fake = install({ grants: [{ capability: 'fs' }] })
    await site.grants.refresh()
    const held = site.grants.get()
    vi.stubGlobal('orivon', { version: 0, app: { grants: () => Promise.reject(withCode('timeout')) } })
    await expect(site.grants.refresh()).rejects.toMatchObject({ code: 'timeout' })
    expect(site.grants.get()).toBe(held)
    const stop = site.grants.subscribe(() => undefined)
    await new Promise((resolve) => setTimeout(resolve, 0))
    stop()
    expect(site.grants.get()).toBe(held)
    expect(fake.appCalls).toEqual(['app.grants'])
  })

  it('refreshes when the document becomes visible, and only while somebody listens', async () => {
    const document = stubDocument()
    const fake = install({ grants: [] })
    const heard = vi.fn()
    const stop = site.grants.subscribe(heard)
    await vi.waitFor(() => { expect(heard).toHaveBeenCalledTimes(1) })
    fake.setGrants([{ capability: 'fs' }])
    document.visibilityState = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(heard).toHaveBeenCalledTimes(1)
    document.visibilityState = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => { expect(heard).toHaveBeenCalledTimes(2) })
    expect(site.grants.get().grants.map((grant) => grant.capability)).toEqual(['fs'])
    stop()
    const reads = fake.appCalls.length
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(fake.appCalls).toHaveLength(reads)
  })

  it('asks the browser to grant, and then reads the grants again', async () => {
    const fake = install({ grants: [] })
    const heard = vi.fn()
    site.grants.subscribe(heard)
    await vi.waitFor(() => { expect(heard).toHaveBeenCalledTimes(1) })
    heard.mockClear()
    expect(await site.grants.request({ capability: 'fs' })).toBe(true)
    expect(fake.appCalls.slice(-2)).toEqual(['app.requestGrant', 'app.grants'])
    expect(site.grants.get().grants.map((grant) => grant.capability)).toEqual(['fs'])
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('reports a request the person declined as false, and still reads again, since the person may have changed something', async () => {
    const fake = install({ grants: [], answerRequests: 'decline' })
    expect(await site.grants.request({ capability: 'fs' })).toBe(false)
    expect(fake.appCalls).toEqual(['app.requestGrant', 'app.grants'])
    expect(site.grants.get().grants).toEqual([])
  })

  it('reads again after a request that failed, and passes the failure on', async () => {
    const fake = install({ grants: [], answerRequests: () => { throw withCode('timeout') } })
    await expect(site.grants.request({ capability: 'fs' })).rejects.toMatchObject({ code: 'timeout' })
    expect(fake.appCalls).toEqual(['app.requestGrant', 'app.grants'])
  })

  it('reads no grants on a surface that refuses everything, and does not throw while following it', async () => {
    install({ state: 'refused' })
    await expect(site.grants.refresh()).rejects.toMatchObject({ code: 'denied' })
    expect(await site.grants.request({ capability: 'fs' }).catch((error: unknown) => error)).toMatchObject({ code: 'denied' })
    site.grants.subscribe(() => undefined)()
  })

  it('reads the empty list of a site the browser does not know, and is refused a request without a prompt', async () => {
    install({ state: 'unregistered' })
    await site.grants.refresh()
    expect(site.grants.get()).toEqual({ loaded: true, grants: [] })
    expect(await site.grants.request({ capability: 'fs' })).toBe(false)
  })
})

describe('onOpenUrl', () => {
  const PAY = 'ethereum:0xabc@1?value=1e18'

  /** Registers a listener that records what it hears, under `name`, in `heard`. */
  function listen (heard: Record<string, string[]>, name: string): () => void {
    heard[name] = []
    return site.onOpenUrl((url) => { heard[name]?.push(url) })
  }

  it('gives a link that arrived before any listener to the first listener only, in order, and then forgets it', () => {
    const fake = install()
    fake.open('web+x://one')
    fake.open('web+x://two')
    const heard: Record<string, string[]> = {}
    listen(heard, 'first')
    expect(heard['first']).toEqual(['web+x://one', 'web+x://two'])
    listen(heard, 'second')
    expect(heard['second']).toEqual([])
    fake.open('web+x://three')
    expect(heard['first']).toEqual(['web+x://one', 'web+x://two', 'web+x://three'])
    expect(heard['second']).toEqual(['web+x://three'])
    listen(heard, 'third')
    expect(heard['third']).toEqual([])
    expect(fake.openUrlRegistrations).toBe(1)
  })

  it('delivers a link that arrives while a listener is registered once, however many listeners register after it', () => {
    const fake = install()
    const heard: Record<string, string[]> = {}
    listen(heard, 'first')
    fake.open(PAY)
    listen(heard, 'second')
    listen(heard, 'third')
    expect(heard).toEqual({ first: [PAY], second: [], third: [] })
  })

  it('does not give a link again to a component that mounts again, as a route change or a development double mount does', () => {
    const fake = install()
    const heard: Record<string, string[]> = {}
    const stop = listen(heard, 'mount 1')
    fake.open(PAY)
    stop()
    listen(heard, 'mount 2')
    expect(heard).toEqual({ 'mount 1': [PAY], 'mount 2': [] })
  })

  it('gives a link to every listener that is registered when it arrives', () => {
    const fake = install()
    const heard: Record<string, string[]> = {}
    listen(heard, 'a')
    listen(heard, 'b')
    fake.open(PAY)
    expect(heard).toEqual({ a: [PAY], b: [PAY] })
  })

  it('keeps what arrived while no listener was registered, as a component that is unmounted leaves it, for the next listener only', () => {
    const fake = install()
    const heard: Record<string, string[]> = {}
    const stop = listen(heard, 'first')
    stop()
    fake.open('web+x://between')
    listen(heard, 'second')
    listen(heard, 'third')
    expect(heard).toEqual({ first: [], second: ['web+x://between'], third: [] })
    expect(fake.openUrlRegistrations).toBe(1)
    expect(fake.openUrlListeners).toBe(1)
  })

  it('counts a link as given to the first listener even when that listener throws on it', () => {
    const fake = install()
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    site.onOpenUrl(() => undefined)()
    fake.open(PAY)
    site.onOpenUrl(() => { throw new Error('listener bug') })
    const heard: Record<string, string[]> = {}
    listen(heard, 'second')
    expect(heard['second']).toEqual([])
    expect(logged).toHaveBeenCalledTimes(1)
  })

  it('gives what was kept once to the first listener, and not to one that registers while it is hearing it', () => {
    const fake = install()
    site.onOpenUrl(() => undefined)()
    fake.open('web+x://one')
    fake.open('web+x://two')
    const heard: Record<string, string[]> = { outer: [] }
    site.onOpenUrl((url) => {
      if (heard['inner'] === undefined) listen(heard, 'inner')
      heard['outer']?.push(url)
    })
    expect(heard['outer']).toEqual(['web+x://one', 'web+x://two'])
    expect(heard['inner']).toEqual([])
  })

  it('stops calling a listener that was removed, and the same function added twice is two listeners', () => {
    const fake = install()
    const seen: string[] = []
    const listener = (url: string): void => { seen.push(url) }
    const stopOne = site.onOpenUrl(listener)
    site.onOpenUrl(listener)
    fake.open('web+x://a')
    expect(seen).toEqual(['web+x://a', 'web+x://a'])
    stopOne()
    stopOne()
    fake.open('web+x://b')
    expect(seen).toEqual(['web+x://a', 'web+x://a', 'web+x://b'])
  })

  it('keeps the last sixteen links of those that arrive with no listener, the number the browser itself holds, and gives them once', () => {
    const fake = install()
    site.onOpenUrl(() => undefined)()
    for (let index = 0; index < 20; index += 1) fake.open(`web+x://${String(index)}`)
    const heard: Record<string, string[]> = {}
    listen(heard, 'first')
    listen(heard, 'second')
    expect(heard['first']).toHaveLength(16)
    expect(heard['first']?.[0]).toBe('web+x://4')
    expect(heard['first']?.[15]).toBe('web+x://19')
    expect(heard['second']).toEqual([])
  })

  it('does not let a listener that throws stop the others, or reach the browser', () => {
    const fake = install()
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const seen: string[] = []
    site.onOpenUrl(() => { throw new Error('listener bug') })
    site.onOpenUrl((url) => seen.push(url))
    expect(() => { fake.open('web+x://a') }).not.toThrow()
    expect(seen).toEqual(['web+x://a'])
    expect(logged).toHaveBeenCalled()
  })

  it('returns a function that does nothing on a surface that refuses the call, and tries the browser again at the next listener', () => {
    const fake = install({ state: 'refused' })
    const stop = site.onOpenUrl(() => undefined)
    expect(typeof stop).toBe('function')
    stop()
    site.onOpenUrl(() => undefined)
    expect(fake.openUrlRegistrations).toBe(2)
  })

  it('refuses a listener that is not a function, as the browser does', () => {
    install()
    expect(() => site.onOpenUrl('x' as never)).toThrow(TypeError)
  })

  it('registers with the browser again when the grants change, so a link poll that stopped for want of a grant starts, and never twice', async () => {
    const fake = install({ grants: [] })
    const seen: string[] = []
    site.onOpenUrl((url) => seen.push(url))
    await site.grants.refresh()
    const registered = fake.openUrlRegistrations
    await site.grants.refresh()
    expect(fake.openUrlRegistrations).toBe(registered)
    fake.setGrants([{ capability: 'fs' }])
    await site.grants.refresh()
    expect(fake.openUrlRegistrations).toBe(registered + 1)
    expect(fake.openUrlListeners).toBe(1)
    fake.open('web+x://after')
    expect(seen).toEqual(['web+x://after'])
  })

  it('does not register with the browser for a page that never listens for links', async () => {
    const fake = install({ grants: [] })
    await site.grants.refresh()
    fake.setGrants([{ capability: 'fs' }])
    await site.grants.refresh()
    expect(fake.openUrlRegistrations).toBe(0)
  })
})
