import { describe, expect, it } from 'vitest'
import { corpus, fuzz } from './gate-corpus.ts'
import { CID, KEY, sharedCore } from './gate-harness.ts'

const core = sharedCore()
const PREFIX = 'orivon:open?u='

/**
 * What the browser's parser refuses, written out again from its rules as text (not copied from the gate), so a link that
 * breaks one fails here whatever the gate believes. Empty when the link obeys all of them.
 */
function broken (link: string): string[] {
  const found: string[] = []
  if (link.length > 2048) found.push('longer than 2048 characters')
  if (!link.startsWith(PREFIX)) return [...found, 'not an orivon:open?u= link']
  const value = link.slice(PREFIX.length)
  if (!/^[A-Za-z0-9\-._~!*'()%]+$/.test(value)) found.push('a character outside the escaped alphabet')
  if (/[?#&=/:@$,;+[\]]/.test(value)) found.push('a separator left unescaped, so the target was not encoded once')
  let target: string
  try { target = decodeURIComponent(value) } catch { return [...found, 'not decodable'] }
  if (/[\u0000-\u0020\u007f-\u00a0\u00ad\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\ufeff\\"<>]/.test(target)) found.push('a control, space, invisible or bidirectional character, or a backslash, in the target')
  const rest = /^(?:[a-z]+:\/\/)?[^/?#]*(.*)$/s.exec(target)?.[1] ?? ''
  if (/%(?:2f|5c)/i.test(rest)) found.push('an escaped slash or backslash')
  if (rest.split(/[?#]/)[0]?.split('/').some((segment) => /^(?:\.|\.\.|%2e|\.%2e|%2e\.|%2e%2e)$/i.test(segment)) === true) found.push('a dot segment in the path')
  if (!/^(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*\.eth|ipfs:\/\/[A-Za-z0-9._~-]+|ipns:\/\/[A-Za-z0-9._~-]+)(?:[/?#]|$)/.test(target)) found.push('a name that is not .eth, ipfs or ipns')
  return found
}

describe('the link', () => {
  it.each([
    ['a name', 'vitalik.eth', 'orivon:open?u=vitalik.eth'],
    ['a name with a path', 'vitalik.eth/blog/post.html', 'orivon:open?u=vitalik.eth%2Fblog%2Fpost.html'],
    ['a name with a path, a query and a fragment', 'vitalik.eth/a?b=c#d', 'orivon:open?u=vitalik.eth%2Fa%3Fb%3Dc%23d'],
    ['an ipfs address', `ipfs://${CID}/x`, `orivon:open?u=ipfs%3A%2F%2F${CID}%2Fx`],
    ['an ipns address', `ipns://${KEY}`, `orivon:open?u=ipns%3A%2F%2F${KEY}`],
    ['a name in capitals, which the browser reads as lower case', 'Vitalik.ETH/A', 'orivon:open?u=vitalik.eth%2FA'],
    ['a page that already holds escapes, which are escaped again', 'vitalik.eth/a%20b', 'orivon:open?u=vitalik.eth%2Fa%2520b'],
    ['a query that holds a u= and a flavour= of the site\'s own, kept inside the one value', 'vitalik.eth/?u=1&flavour=ab', 'orivon:open?u=vitalik.eth%2F%3Fu%3D1%26flavour%3Dab']
  ])('encodes the target once: %s', (_name, target, link) => {
    expect(core.linkFor(target)).toBe(link)
  })

  it('gives each of these the very link the browser reads back as that target', () => {
    // Held in full by the parity test; here the three forms a site has.
    for (const target of ['vitalik.eth/a?b=c#d', `ipfs://${CID}/x`, `ipns://${KEY}`]) {
      expect(decodeURIComponent((core.linkFor(target) as string).slice(PREFIX.length))).toBe(target)
    }
  })

  it('obeys every rule of the browser for each target of the corpus it emits one for', () => {
    let emitted = 0
    const wrong: string[] = []
    for (const target of corpus()) {
      const link = core.linkFor(target)
      if (link === undefined) continue
      emitted += 1
      const problems = broken(link)
      if (problems.length > 0) wrong.push(`${target.slice(0, 80)}: ${problems.join('; ')}`)
    }
    expect(wrong.slice(0, 5)).toEqual([])
    expect(emitted).toBeGreaterThan(10000)
  })

  it('never throws, whatever it is given', () => {
    for (const target of fuzz(3000)) expect(() => core.linkFor(target), target).not.toThrow()
    for (const value of [undefined, null, 5, {}, [], true]) expect(core.linkFor(value as never)).toBeUndefined()
    expect(core.linkFor('')).toBeUndefined()
  })
})

describe('the link degrades one part at a time, in a fixed order', () => {
  it('keeps everything when the browser takes everything', () => {
    expect(core.linkFor('vitalik.eth/a/b?x=1&y=2#/route')).toBe('orivon:open?u=vitalik.eth%2Fa%2Fb%3Fx%3D1%26y%3D2%23%2Froute')
  })

  it('first drops the fragment: an escaped slash in it, a backslash in it, or a length that is too much', () => {
    const query = '?x=1'
    expect(core.linkFor(`vitalik.eth/a${query}#a%2Fb`)).toBe(core.linkFor(`vitalik.eth/a${query}`))
    expect(core.linkFor(`vitalik.eth/a${query}#a\\b`)).toBe(core.linkFor(`vitalik.eth/a${query}`))
    expect(core.linkFor(`vitalik.eth/a${query}#${'h'.repeat(2100)}`)).toBe(core.linkFor(`vitalik.eth/a${query}`))
    expect(core.linkFor(`vitalik.eth/a${query}#a%2Fb`)).toBe('orivon:open?u=vitalik.eth%2Fa%3Fx%3D1')
  })

  it('then drops the query, and the fragment with it: an escaped slash in the query, a backslash in it, or a length that is too much', () => {
    expect(core.linkFor('vitalik.eth/a?next=%2Fhome#top')).toBe('orivon:open?u=vitalik.eth%2Fa')
    expect(core.linkFor('vitalik.eth/a?next=%2fhome')).toBe('orivon:open?u=vitalik.eth%2Fa')
    expect(core.linkFor('vitalik.eth/a?x=a\\b#top')).toBe('orivon:open?u=vitalik.eth%2Fa')
    expect(core.linkFor(`vitalik.eth/a?x=${'q'.repeat(2100)}`)).toBe('orivon:open?u=vitalik.eth%2Fa')
  })

  it('then drops the path: an escaped slash in it, a dot segment, a backslash, or a length that is too much', () => {
    for (const path of ['/a%2Fb', '/a%5cb', '/a/../b', '/%2e%2e/x', '/a/./b', `/${'p'.repeat(2100)}`]) {
      expect(core.linkFor(`vitalik.eth${path}?x=1#top`), path).toBe('orivon:open?u=vitalik.eth')
    }
    expect(core.linkFor(`ipfs://${CID}/a%2Fb?x=1`)).toBe(`orivon:open?u=ipfs%3A%2F%2F${CID}`)
  })

  it('ends with no link when not even the name is one the browser reads', () => {
    for (const target of ['a_b.eth/x', 'eth', '.eth', 'a..eth', 'example.com', 'https://vitalik.eth', 'ipfs://', 'ipfs://a b', `ipfs://${'a'.repeat(254)}`, 'vitalik.eth.example/x']) {
      expect(core.linkFor(target), target).toBeUndefined()
    }
  })

  it('degrades by a rung only as far as it must: a later part is never dropped for an earlier one that was fine', () => {
    expect(core.linkFor('vitalik.eth/a%20b/c?x=1#top')).toBe('orivon:open?u=vitalik.eth%2Fa%2520b%2Fc%3Fx%3D1%23top')
    expect(core.linkFor('vitalik.eth/a/b?x=1#top%5Cx')).toBe('orivon:open?u=vitalik.eth%2Fa%2Fb%3Fx%3D1')
  })

  it('counts the encoded length: a fragment that grows when it is encoded can cost the whole link its place', () => {
    // 2048 minus the prefix and the encoded name `vitalik.eth%2F`, then a path of characters that each become three.
    const room = 2048 - PREFIX.length - 'vitalik.eth%2F'.length
    const fits = (count: number): string => `vitalik.eth/${'-'.repeat(count)}`
    expect(core.linkFor(fits(room))?.length).toBe(2048)
    expect(core.linkFor(fits(room + 1))).toBe('orivon:open?u=vitalik.eth')
    const spaced = `vitalik.eth/${'%20'.repeat(Math.floor(room / 5) + 1)}`
    expect(core.linkFor(spaced)).toBe('orivon:open?u=vitalik.eth')
  })
})

describe('the download address', () => {
  it('is the one fixed address, with the very value the link carries after #open=', () => {
    const link = core.linkFor('vitalik.eth/a?b=c#d') as string
    expect(core.downloadFor(link)).toBe('https://latest.orivonstack.com/#open=vitalik.eth%2Fa%3Fb%3Dc%23d')
    expect(core.downloadFor(link).split('#open=')[1]).toBe(link.slice(PREFIX.length))
  })

  it('has the same value for an ipfs address', () => {
    const link = core.linkFor(`ipfs://${CID}/x`) as string
    expect(core.downloadFor(link)).toBe(`https://latest.orivonstack.com/#open=ipfs%3A%2F%2F${CID}%2Fx`)
  })

  it('is the address alone when there is no link', () => {
    expect(core.downloadFor(undefined)).toBe('https://latest.orivonstack.com/')
    expect(core.downloadFor('')).toBe('https://latest.orivonstack.com/')
    expect(core.downloadFor(core.linkFor('a_b.eth'))).toBe('https://latest.orivonstack.com/')
  })

  it('carries nothing but an escaped value: anything else it is handed is left out', () => {
    for (const link of ['https://example.com/', 'orivon:open?u=', 'orivon:open?u=vitalik.eth/a', 'orivon:open?u=a b', 'orivon:open?u=a#b', 'orivon:open?u=%%', 'orivon:open?u=a<b>', 'ORIVON:open?u=vitalik.eth']) {
      expect(core.downloadFor(link), link).toBe('https://latest.orivonstack.com/')
    }
    for (const value of [5, null, {}, []]) expect(core.downloadFor(value as never)).toBe('https://latest.orivonstack.com/')
  })

  it('has no file name, no version and nothing that depends on the system', () => {
    expect(core.DOWNLOAD).toBe('https://latest.orivonstack.com/')
    expect(core.LINK).toBe(PREFIX)
  })
})
