// How the proxy reaches `localhost`: the addresses this computer names, then the loopback of the family it does not.
import type { LookupAddress } from 'node:dns'
import { connect } from 'node:net'
import type { LookupFunction } from 'node:net'
import { describe, expect, it } from 'vitest'
import { LOOPBACK_WINDOW_MS, lookupWithLoopbacks, reachUpstream } from '../src/dev/proxy-upstream.ts'

const V4: LookupAddress = { address: '127.0.0.1', family: 4 }
const V6: LookupAddress = { address: '::1', family: 6 }

/** A resolver that names `found` for any host, and a record of the hosts it was asked. */
function resolver (found: LookupAddress[]): { lookup: LookupFunction, asked: string[] } {
  const asked: string[] = []
  const lookup: LookupFunction = (host, options, callback) => {
    asked.push(host)
    if (options.all === true) callback(null, found)
    else callback(null, found[0]?.address ?? '', found[0]?.family)
  }
  return { lookup, asked }
}

function all (lookup: LookupFunction, host: string, options: { family?: number } = {}): Promise<LookupAddress[]> {
  return new Promise((done, fail) => {
    lookup(host, { ...options, all: true }, (error, found) => { if (error !== null) fail(error); else done(found as LookupAddress[]) })
  })
}

describe('the lookup of the dev server\'s host', () => {
  it.each([
    ['one IPv4 address', [V4], [V4, V6]],
    ['one IPv6 address', [V6], [V6, V4]],
    ['both, in the order this computer names them', [V6, V4], [V6, V4]],
    ['both, IPv4 first', [V4, V6], [V4, V6]],
    ['none', [], [V4, V6]]
  ])('gives both loopbacks for localhost when this computer names %s', async (name, named, expected) => {
    expect(await all(lookupWithLoopbacks(resolver(named).lookup), 'localhost')).toEqual(expected)
    expect(await all(lookupWithLoopbacks(resolver(named).lookup), 'LocalHost.')).toEqual(expected)
  })

  it('keeps to the family a caller asks for', async () => {
    expect(await all(lookupWithLoopbacks(resolver([V4]).lookup), 'localhost', { family: 6 })).toEqual([V6])
    expect(await all(lookupWithLoopbacks(resolver([V4]).lookup), 'localhost', { family: 4 })).toEqual([V4])
  })

  it('answers the first address to a caller that asks for one', async () => {
    const lookup = lookupWithLoopbacks(resolver([V6]).lookup)
    const one = await new Promise<[string, number | undefined]>((done) => { lookup('localhost', {}, (error, address, family) => { done([String(address), family]) }) })
    expect(one).toEqual(['::1', 6])
  })

  it('asks the resolver for every other host and adds nothing', async () => {
    const { lookup, asked } = resolver([{ address: '10.0.0.5', family: 4 }])
    expect(await all(lookupWithLoopbacks(lookup), 'dev.example.test')).toEqual([{ address: '10.0.0.5', family: 4 }])
    expect(asked).toEqual(['dev.example.test'])
  })
})

describe('the address where the dev server answered', () => {
  /** No address is connected to here: the lists are only read. */
  const FOREIGN: LookupAddress = { address: '203.0.113.9', family: 4 }
  const upstream = (named: LookupAddress[], url = 'http://localhost:5173') => reachUpstream(new URL(url), lookupWithLoopbacks(resolver(named).lookup))

  it('comes first in what a connection is given, and the others follow in the order the lookup gave them', async () => {
    const up = upstream([V4, V6])
    expect(await all(up.connecting().lookup, 'localhost')).toEqual([V4, V6])
    up.found('::1')
    expect(await all(up.connecting().lookup, 'localhost')).toEqual([V6, V4])
    up.found('127.0.0.1')
    expect(await all(up.connecting().lookup, 'localhost')).toEqual([V4, V6])
  })

  it('is the one address given to a caller that asks for one, and the one that stays when the caller asks for a family', async () => {
    const up = upstream([V4, V6])
    up.found('::1')
    const one = await new Promise<[string, number | undefined]>((done) => { up.connecting().lookup('localhost', {}, (error, address, family) => { done([String(address), family]) }) })
    expect(one).toEqual(['::1', 6])
    expect(await all(up.connecting().lookup, 'localhost', { family: 4 })).toEqual([V4])
    expect(await all(up.connecting().lookup, 'localhost', { family: 6 })).toEqual([V6])
  })

  it('changes nothing when it is nothing, or an address that is not a loopback, or one the lookup does not name', async () => {
    const up = upstream([V6, V4, FOREIGN])
    for (const address of [undefined, FOREIGN.address, '::ffff:7f00:1', '10.0.0.5', '', 'localhost']) {
      up.found(address)
      expect(await all(up.connecting().lookup, 'localhost'), String(address)).toEqual([V6, V4, FOREIGN])
    }
    up.found('127.0.0.2')
    expect(await all(up.connecting().lookup, 'localhost')).toEqual([V6, V4, FOREIGN])
  })

  it('is taught by an answer only while none is known: `learned` fills an empty place and moves nothing after, on any machine', async () => {
    const up = upstream([V4, V6])
    up.learned(undefined)
    up.learned('203.0.113.9')
    up.learned('10.0.0.5')
    expect(await all(up.connecting().lookup, 'localhost'), 'nothing a loopback address was taught').toEqual([V4, V6])
    up.learned('::1')
    expect(await all(up.connecting().lookup, 'localhost'), 'the first loopback address taught').toEqual([V6, V4])
    up.learned('127.0.0.1')
    expect(await all(up.connecting().lookup, 'localhost'), 'a later answer from the other family').toEqual([V6, V4])
    up.learned(undefined)
    expect(await all(up.connecting().lookup, 'localhost')).toEqual([V6, V4])
  })

  it('is replaced by what the wait found: `found` moves an address `learned` set, and a loopback address only', async () => {
    const up = upstream([V4, V6])
    up.learned('::1')
    up.found('127.0.0.1')
    expect(await all(up.connecting().lookup, 'localhost')).toEqual([V4, V6])
    up.learned('::1')
    expect(await all(up.connecting().lookup, 'localhost'), 'an address found is not moved by an answer').toEqual([V4, V6])
    up.found('::1')
    expect(await all(up.connecting().lookup, 'localhost')).toEqual([V6, V4])
    for (const address of [undefined, '10.0.0.5', '203.0.113.9']) {
      up.found(address)
      expect(await all(up.connecting().lookup, 'localhost'), String(address)).toEqual([V6, V4])
    }
  })

  it('is taught by `learned` as `found` is told: an address from the first answer that is not a loopback one leaves the place empty for the next', async () => {
    const up = upstream([V4, V6])
    up.learned('10.0.0.5')
    up.learned('::1')
    expect(await all(up.connecting().lookup, 'localhost')).toEqual([V6, V4])
  })

  it('gives a failure of the lookup as it is when it names nothing', async () => {
    const failing: LookupFunction = (_host, _options, callback) => { callback(Object.assign(new Error('ETIMEDOUT'), { code: 'ETIMEDOUT' }), '') }
    const up = reachUpstream(new URL('http://dev.example.test:3000'), failing)
    await expect(all(up.connecting().lookup, 'dev.example.test')).rejects.toMatchObject({ code: 'ETIMEDOUT' })
  })

  it('makes a connection to localhost wait at least five seconds for an address before it tries the next beside it, and leaves any other host to Node', () => {
    expect(LOOPBACK_WINDOW_MS).toBeGreaterThanOrEqual(5000)
    expect(upstream([V4]).connecting().autoSelectFamilyAttemptTimeout).toBe(LOOPBACK_WINDOW_MS)
    expect(upstream([V4], 'http://LocalHost.:5173').connecting().autoSelectFamilyAttemptTimeout).toBe(LOOPBACK_WINDOW_MS)
    expect(upstream([V4], 'http://dev.example.test:5173').connecting().autoSelectFamilyAttemptTimeout).toBeUndefined()
    expect(upstream([V4]).connecting()).toMatchObject({ host: 'localhost', port: 5173, autoSelectFamily: true })
  })
})

describe('a lookup that names no address', () => {
  /** What a caller asks in: every address, the first one, or every address of one family. */
  const FORMS: [string, { all?: boolean, family?: number }][] = [['every address', { all: true }], ['one address', {}], ['every address of a family', { all: true, family: 4 }]]
  const asked = (lookup: LookupFunction, options: { all?: boolean, family?: number }): Promise<string> =>
    new Promise((done) => { lookup('dev.example.test', options, (error, address) => { done(error === null ? `an answer: ${JSON.stringify(address)}` : `error ${String((error as NodeJS.ErrnoException).code)}`) }) })
  const answering = (error: Error | null): LookupFunction => (_host, _options, callback) => { callback(error, []) }

  it.each(FORMS)('is ENOTFOUND when the lookup answers no error and no address, for a caller that asks for %s', async (_form, options) => {
    const up = reachUpstream(new URL('http://dev.example.test:3000'), answering(null))
    expect(await asked(up.connecting().lookup, options)).toBe('error ENOTFOUND')
  })

  it.each(FORMS)('is ENOTFOUND also where the dev server has been found, for a caller that asks for %s', async (_form, options) => {
    const up = reachUpstream(new URL('http://dev.example.test:3000'), answering(null))
    up.found('::1')
    expect(await asked(up.connecting().lookup, options)).toBe('error ENOTFOUND')
  })

  it.each(FORMS)('keeps the error of a lookup that failed and named nothing, for a caller that asks for %s', async (_form, options) => {
    const up = reachUpstream(new URL('http://dev.example.test:3000'), answering(Object.assign(new Error('x'), { code: 'ESERVFAIL' })))
    expect(await asked(up.connecting().lookup, options)).toBe('error ESERVFAIL')
  })

  it('is what a connection to it ends in: an error the request can answer, where an empty list thrown inside the connection had nobody to catch it', async () => {
    const later: LookupFunction = (_host, _options, callback) => { setImmediate(() => { callback(null, []) }) }
    const socket = connect(reachUpstream(new URL('http://dev.example.test:9'), later).connecting())
    const ended = await new Promise<string>((done) => {
      socket.on('error', (error: NodeJS.ErrnoException) => { done(`error ${String(error.code)}`) })
      socket.on('connect', () => { done('connected') })
      setTimeout(() => { done('nothing in two seconds') }, 2000)
    })
    socket.destroy()
    expect(ended).toBe('error ENOTFOUND')
  })

  it('is ENOTFOUND from the lookup that adds the loopbacks to localhost, for a family it has none of', async () => {
    const lookup = lookupWithLoopbacks(resolver([]).lookup)
    await expect(all(lookup, 'localhost', { family: 5 })).rejects.toMatchObject({ code: 'ENOTFOUND' })
  })
})
