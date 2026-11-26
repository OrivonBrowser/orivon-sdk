// How the proxy reaches `localhost`: the addresses this computer names, then the loopback of the family it does not.
import type { LookupAddress } from 'node:dns'
import type { LookupFunction } from 'node:net'
import { describe, expect, it } from 'vitest'
import { lookupWithLoopbacks } from '../src/dev/proxy-upstream.ts'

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
