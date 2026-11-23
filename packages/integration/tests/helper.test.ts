import { getEventListeners } from 'node:events'
import { mkdtemp, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import compatTable from '@orivon/standards/compat' with { type: 'json' }
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { agent, defineIntegration, progress, provideTunnel, refuse, useCode, withDeadline } from '../src/index.js'
import { createTestHost, loadEntry } from '../src/test-host/index.ts'
import type { TestHost } from '../src/test-host/index.ts'

const SITE = join(import.meta.dirname, 'fixtures', 'names-site')
const manifest = JSON.parse(await readFile(join(SITE, '.well-known', 'orivon.json'), 'utf8')) as { integrations: never[] }
const ANSWER = { ownerDefault: null, records: [], provenance: { by: 'Acme', proven: false } }

let open: TestHost | undefined
/** A host with the page's globals in place and no script run, so a test can call the helper as the page would. */
async function standing (entryId = 'acme-names', extra: Parameters<typeof createTestHost>[0] extends infer O ? Partial<O> : never = {}): Promise<TestHost> {
  open = createTestHost({ manifest, entryId, ...extra })
  await loadEntry(SITE, 'empty.html', open.host)
  return open
}
afterEach(() => {
  open?.close()
  open = undefined
  vi.useRealTimers()
})

const caught = async (call: () => unknown): Promise<{ code?: unknown, message?: string, cause?: unknown }> => {
  try {
    await call()
  } catch (error) {
    return error as { code?: unknown, message?: string }
  }
  return {}
}

describe('refuse', () => {
  it('is an error carrying one of the five codes', () => {
    for (const code of ['invalid', 'unavailable', 'limit', 'denied', 'timeout'] as const) {
      expect(refuse(code, 'why')).toMatchObject({ code, message: 'why' })
      expect(refuse(code, 'why')).toBeInstanceOf(Error)
    }
  })

  it('throws at once for any other code, since a wrong code is a bug', () => {
    expect(() => refuse('closed' as never, 'why')).toThrow(/"closed" is not one of invalid, unavailable, limit, denied, timeout/)
  })
})

describe('defineIntegration', () => {
  it('throws a clear error where no browser hosts the page', () => {
    expect(() => defineIntegration({ NAMES_0_3: { resolve: async () => ANSWER } })).toThrow('this page is run by the browser as an integration')
  })

  it('provides each code, and returns the host', async () => {
    const t = await standing()
    expect(defineIntegration({ NAMES_0_3: { resolve: async () => ANSWER } })).toBe(t.host)
    expect(Object.keys(t.provided)).toEqual(['NAMES_0_3'])
  })

  it('leaves a thrown refusal with its code, and answers any other failure unavailable after logging it, with its message for a folder loaded for testing', async () => {
    const t = await standing()
    defineIntegration({
      NAMES_0_3: {
        async resolve (_context, name) {
          if (name === 'refused.acme') throw refuse('denied', 'not for you')
          if (name === 'coded.acme') throw Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' })
          throw new TypeError('boom')
        }
      }
    }, { id: 'acme-names' })
    const resolve = t.provided['NAMES_0_3']!['resolve']!
    expect(await caught(async () => await resolve(t.context(), 'refused.acme'))).toMatchObject({ code: 'denied', message: 'not for you' })
    expect(await caught(async () => await resolve(t.context(), 'coded.acme'))).toMatchObject({ code: 'unavailable', message: 'socket hang up' })
    const boom = await caught(async () => await resolve(t.context(), 'other.acme'))
    expect(boom).toMatchObject({ code: 'unavailable', message: 'boom', cause: expect.any(TypeError) as unknown })
    expect(t.logs).toEqual([
      { level: 'error', text: '[acme-names] NAMES_0_3.resolve failed: socket hang up' },
      { level: 'error', text: '[acme-names] NAMES_0_3.resolve failed: boom' }
    ])
  })

  it('calls each function on the object it was written in', async () => {
    const t = await standing()
    let receiver: unknown
    const impl = { async resolve () { receiver = this; return ANSWER } }
    defineIntegration({ NAMES_0_3: impl })
    await t.provided['NAMES_0_3']!['resolve']!(t.context(), 'x.acme')
    expect(receiver).toBe(impl)
  })

  it('leaves a member that is not a function for the host to refuse', async () => {
    await standing()
    expect(await caught(() => defineIntegration({ NAMES_0_3: { resolve: 'x' as never } }))).toMatchObject({ code: 'invalid', message: 'resolve is not a function' })
  })
})

/** The rule the sync read out of the newest Orivon: how a page served from a folder loaded for testing is told from any other. */
const FOLDER = (compatTable as { entries: { unpackedHostRule?: { protocol: string, host: string, slug: string } }[] }).entries.at(-1)?.unpackedHostRule

describe('the line of a thrown error', () => {
  const FOLDER_ORIGIN = 'https://acme-names-0123abcd.unpacked.invalid'
  const TRAP = 'looking up shop.acme: the registry says no'
  let hour = 0

  // The helper's log budget is module state, 20 lines a minute: each test, and each failure in a loop, starts a minute later than the one before.
  beforeEach(() => {
    hour += 1
    vi.useFakeTimers({ now: Date.now() + hour * 3_600_000 })
  })

  /** The log lines of one failing resolve on a host served at `origin`; `thrown` is what the function throws. */
  async function lines (origin: string | undefined, thrown: unknown = new TypeError(TRAP)): Promise<string[]> {
    vi.advanceTimersByTime(61_000)
    const t = await standing('acme-names', origin === undefined ? {} : { origin })
    defineIntegration({ NAMES_0_3: { async resolve () { throw thrown } } }, { id: 'acme-names' })
    await caught(async () => await t.provided['NAMES_0_3']!['resolve']!(t.context(), 'shop.acme'))
    return t.logs.map((line) => line.text)
  }

  it('carries the message for a folder loaded for testing, which is what a test host serves by default', async () => {
    expect(await lines(undefined)).toEqual([`[acme-names] NAMES_0_3.resolve failed: ${TRAP}`])
    expect(await lines(FOLDER_ORIGIN)).toEqual([`[acme-names] NAMES_0_3.resolve failed: ${TRAP}`])
  })

  it('names only what was thrown for an installed integration, and still answers unavailable with the message', async () => {
    const t = await standing('acme-names', { origin: 'https://acme.org' })
    defineIntegration({ NAMES_0_3: { async resolve () { throw new TypeError(TRAP) } } }, { id: 'acme-names' })
    const failure = await caught(async () => await t.provided['NAMES_0_3']!['resolve']!(t.context(), 'shop.acme'))
    expect(failure).toMatchObject({ code: 'unavailable', message: TRAP, cause: expect.any(TypeError) as unknown })
    expect(t.logs).toEqual([{ level: 'error', text: '[acme-names] NAMES_0_3.resolve failed: threw TypeError' }])
  })

  it('names the class of what was thrown, and nothing a person could have put in a name', async () => {
    class ResolverError extends Error { override name = 'ResolverError' }
    expect(await lines('https://acme.org', new ResolverError(TRAP))).toEqual(['[acme-names] NAMES_0_3.resolve failed: threw ResolverError'])
    expect(await lines('https://acme.org', Object.assign(new Error(TRAP), { name: 'Cannot resolve shop.acme' }))).toEqual(['[acme-names] NAMES_0_3.resolve failed: threw Error'])
    expect(await lines('https://acme.org', Object.assign(new Error(TRAP), { code: 'ECONNRESET' }))).toEqual(['[acme-names] NAMES_0_3.resolve failed: threw Error'])
    expect(await lines('https://acme.org', TRAP)).toEqual(['[acme-names] NAMES_0_3.resolve failed: threw something that is not an Error'])
    expect(await lines('https://acme.org', { message: TRAP })).toEqual(['[acme-names] NAMES_0_3.resolve failed: threw something that is not an Error'])
  })

  it('is a folder only at the host the browser serves one at: over https, a name and eight hex digits under the unpacked name', async () => {
    const said = (host: string): string => `[acme-names] NAMES_0_3.resolve failed: ${host === 'folder' ? TRAP : 'threw TypeError'}`
    const folders = ['https://a-0123abcd.unpacked.invalid', 'https://acme-names-0123abcd.unpacked.invalid:8443', 'https://ACME-NAMES-0123ABCD.UNPACKED.INVALID', 'https://acme-names-0123abcd.unpacked.invalid.', `https://${'a'.repeat(54)}-0123abcd.unpacked.invalid`]
    const others = [
      'http://acme-names-0123abcd.unpacked.invalid', 'https://unpacked.invalid', 'https://acme.unpacked.invalid', 'https://acme-names-0123abc.unpacked.invalid', 'https://acme-names-0123abcg.unpacked.invalid',
      'https://-acme-0123abcd.unpacked.invalid', 'https://x.acme-names-0123abcd.unpacked.invalid', 'https://acme-names-0123abcd.unpacked.invalid.example.com', 'https://acme-names-0123abcd.example.com',
      `https://${'a'.repeat(55)}-0123abcd.unpacked.invalid`, 'https://acme.org'
    ]
    for (const origin of folders) expect(await lines(origin), origin).toEqual([said('folder')])
    for (const origin of others) expect(await lines(origin), origin).toEqual([said('other')])
  })

  it('says only what was thrown when the page has no location at all', async () => {
    const t = await standing()
    ;(globalThis as unknown as { window: { location?: unknown } }).window.location = undefined
    defineIntegration({ NAMES_0_3: { async resolve () { throw new TypeError(TRAP) } } }, { id: 'acme-names' })
    await caught(async () => await t.provided['NAMES_0_3']!['resolve']!(t.context(), 'shop.acme'))
    expect(t.logs).toEqual([{ level: 'error', text: '[acme-names] NAMES_0_3.resolve failed: threw TypeError' }])
  })

  it('reads the host of a folder as the sync read it out of Orivon, in the helper and in the host a test serves', async () => {
    expect(FOLDER).toBeDefined()
    const written = await readFile(join(import.meta.dirname, '..', 'src', 'index.js'), 'utf8')
    expect(/^const FOLDER_PROTOCOL = '(.+)'$/m.exec(written)?.[1]).toBe(FOLDER?.protocol)
    expect(/^const FOLDER_HOST = '(.+)'$/m.exec(written)?.[1]).toBe(FOLDER?.host)
    expect(/^const FOLDER_LABEL = \/(.+)\/$/m.exec(written)?.[1]).toBe(FOLDER?.slug)
    await standing()
    const served = (globalThis as unknown as { window: { location: URL } }).window.location
    expect(served.protocol).toBe(FOLDER?.protocol)
    expect(served.hostname.endsWith(`.${String(FOLDER?.host)}`)).toBe(true)
    expect(new RegExp(String(FOLDER?.slug)).test(served.hostname.slice(0, -String(FOLDER?.host).length - 1))).toBe(true)
  })

  it('refuses a test host made for an origin that is no address', () => {
    expect(() => createTestHost({ manifest, entryId: 'acme-names', origin: 'acme' })).toThrow('origin "acme" is not an address')
  })
})

describe('log', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetModules()
  })

  /** A fresh copy of the module, since its budget is module state, and a host standing for it. */
  async function fresh (options?: { id?: string, debug?: boolean }) {
    const t = await standing()
    const { defineIntegration: define, log } = await import('../src/index.js')
    define({ NAMES_0_3: { resolve: async () => ANSWER } }, options)
    return { t, log }
  }

  it('writes one line to console.warn or console.error, prefixed with the id and joined by spaces', async () => {
    const { t, log } = await fresh({ id: 'acme' })
    log.warn('slow', 'answer', 3)
    log.error(new RangeError('too big'), { a: 1 })
    expect(t.logs).toEqual([{ level: 'warn', text: '[acme] slow answer 3' }, { level: 'error', text: '[acme] RangeError: too big {"a":1}' }])
  })

  it('has no prefix when no id was given, and cuts a line to 500 characters', async () => {
    const { t, log } = await fresh()
    log.warn('x'.repeat(600))
    expect(t.logs[0]?.text).toBe('x'.repeat(500))
  })

  it('drops the 21st line in a minute and says how many when the minute ends', async () => {
    const { t, log } = await fresh({ id: 'acme' })
    for (let line = 1; line <= 25; line += 1) log.warn(`line ${line}`)
    expect(t.logs).toHaveLength(20)
    expect(t.logs.at(-1)?.text).toBe('[acme] line 20')
    vi.advanceTimersByTime(59_000)
    expect(t.logs).toHaveLength(20)
    vi.advanceTimersByTime(1_000)
    expect(t.logs).toHaveLength(21)
    expect(t.logs.at(-1)).toEqual({ level: 'warn', text: '[acme] ... 5 more lines dropped this minute' })
    log.warn('next minute')
    expect(t.logs.at(-1)?.text).toBe('[acme] next minute')
  })

  it('shares one budget between warn and error, and says nothing when nothing was dropped', async () => {
    const { t, log } = await fresh()
    for (let line = 1; line <= 10; line += 1) { log.warn('w'); log.error('e') }
    vi.advanceTimersByTime(120_000)
    expect(t.logs).toHaveLength(20)
    log.warn('later')
    expect(t.logs).toHaveLength(21)
  })

  it('writes debug to console.log only when debug is on', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    const quiet = await fresh({ id: 'acme' })
    quiet.log.debug('hidden')
    expect(spy).not.toHaveBeenCalled()
    quiet.t.close()
    vi.resetModules()
    const loud = await fresh({ id: 'acme', debug: true })
    loud.log.debug('shown', 1)
    expect(spy).toHaveBeenCalledWith('[acme] shown 1')
    expect(loud.t.logs).toEqual([])
    spy.mockRestore()
  })
})

describe('progress', () => {
  it('cuts the line to 100 characters and passes the fraction', () => {
    const lines: unknown[][] = []
    progress({ progress: (...given) => lines.push(given) }, 'y'.repeat(150), 0.5)
    expect(lines).toEqual([['y'.repeat(100), 0.5]])
  })

  it('never throws, on a context without progress or one whose progress throws', () => {
    expect(() => progress({} as never, 'a line')).not.toThrow()
    expect(() => progress({ progress: () => { throw new Error('no') } }, 'a line')).not.toThrow()
  })
})

describe('useCode', () => {
  it('asks the host or the context, and gives the handle or null', async () => {
    const t = await standing('acme-names', { answers: { 'NAMES_0_3.resolve': ANSWER }, decline: ['NAMES_0_2'] })
    const handle = await useCode(t.host, 'NAMES_0_3', { groups: ['resolve'] })
    expect(await handle?.resolve('shop.acme')).toBe(ANSWER)
    expect(await useCode(t.context(), 'NAMES_0_2')).toBeNull()
    expect(t.uses).toEqual([{ codes: ['NAMES_0_3'], groups: ['resolve'] }, { codes: ['NAMES_0_2'], groups: undefined }])
  })
})

describe('withDeadline', () => {
  const controller = (): { signal: AbortSignal, abort: () => void } => {
    const abortion = new AbortController()
    return { signal: abortion.signal, abort: () => { abortion.abort() } }
  }

  it('settles with the promise and removes its listener', async () => {
    const { signal } = controller()
    expect(await withDeadline({ signal }, Promise.resolve('answer'))).toBe('answer')
    await expect(withDeadline({ signal }, Promise.reject(new Error('own failure')))).rejects.toThrow('own failure')
    expect(getEventListeners(signal, 'abort')).toHaveLength(0)
  })

  it('rejects timeout when the signal fires first, and the promise settling later is not an unhandled rejection', async () => {
    const { signal, abort } = controller()
    let fail: (error: Error) => void = () => undefined
    const slow = new Promise<never>((_resolve, reject) => { fail = reject })
    const waiting = withDeadline({ signal }, slow)
    abort()
    await expect(waiting).rejects.toMatchObject({ code: 'timeout' })
    fail(new Error('late'))
    await Promise.resolve()
    expect(getEventListeners(signal, 'abort')).toHaveLength(0)
  })

  it('rejects timeout at once for a signal that has fired already', async () => {
    const { signal, abort } = controller()
    abort()
    await expect(withDeadline({ signal }, new Promise(() => undefined))).rejects.toMatchObject({ code: 'timeout' })
    expect(getEventListeners(signal, 'abort')).toHaveLength(0)
  })
})

describe('provideTunnel and agent', () => {
  it('throw a clear error where the host lacks them', async () => {
    await standing()
    expect(() => provideTunnel(async () => { throw new Error('never opened') })).toThrow('only an integration of type "tunnel"')
    expect(() => agent()).toThrow('only an integration of type "ai-agent"')
  })

  it('pass through where the host has them', async () => {
    const tunnelManifest = { integrations: [{ id: 'tun', name: 'Tun', type: 'tunnel', kinds: ['tcp'] }, { id: 'bot', name: 'Bot', type: 'ai-agent', panel: 'panel.html' }] }
    const tunnel = createTestHost({ manifest: tunnelManifest as never, entryId: 'tun' })
    await loadEntry(SITE, 'empty.html', tunnel.host)
    const open = async (): Promise<never> => { throw new Error('never opened') }
    provideTunnel(open)
    expect(tunnel.opener).toBe(open)
    tunnel.close()
    const bot = createTestHost({ manifest: tunnelManifest as never, entryId: 'bot' })
    await loadEntry(SITE, 'empty.html', bot.host)
    expect(agent()).toBe(bot.host.agent)
    bot.close()
  })
})
