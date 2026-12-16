// `*.example.com` in a network pattern of `capabilities.net.https.connect`, `net.tcp.connect` and `net.udp.send`: which hosts a pattern may
// write and which it may not, each refusal a problem that names the file, the line and what to write instead.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { loadCompat } from '../src/compat.ts'
import { problem } from '../src/findings.ts'
import { placeOf } from '../src/json-position.ts'
import { capabilitiesRule } from '../src/rules/capabilities.ts'
import { hostSpecOf, parsePattern } from '../src/rules/host-pattern.ts'
import * as words from '../src/words.ts'
import { withRoot } from './support.ts'

/** The host of a pattern as the rules read it: what `parsePattern` makes of `pattern`, then what `hostSpecOf` makes of its host. */
const specOf = (pattern: string): ReturnType<typeof hostSpecOf> => hostSpecOf((parsePattern(pattern) as NonNullable<ReturnType<typeof parsePattern>>).host)

describe('the host of a pattern', () => {
  it('is `*`, a name or an address, or a sub-domain wildcard: `*.` and the domain whose names it reaches', () => {
    expect(specOf('*:443')).toEqual({ kind: 'any' })
    expect(specOf('api.example.com:443')).toEqual({ kind: 'name', host: 'api.example.com' })
    expect(specOf('93.184.216.34:443')).toEqual({ kind: 'name', host: '93.184.216.34' })
    expect(specOf('[2001:db8::1]:443')).toEqual({ kind: 'name', host: '2001:db8::1' })
    expect(specOf('*.example.com:443')).toEqual({ kind: 'sub-domain', rest: 'example.com' })
    expect(specOf('*.rr3.googlevideo.com:443')).toEqual({ kind: 'sub-domain', rest: 'rr3.googlevideo.com' })
  })

  it('takes a domain below a suffix that a service hands out, and below one of two labels', () => {
    expect(specOf('*.alice.github.io:443')).toEqual({ kind: 'sub-domain', rest: 'alice.github.io' })
    expect(specOf('*.example.co.uk:443')).toEqual({ kind: 'sub-domain', rest: 'example.co.uk' })
    expect(specOf('*.example.test:443')).toEqual({ kind: 'sub-domain', rest: 'example.test' })
  })

  it('is read as every host is: letters in lower case, no root dot', () => {
    expect(specOf('*.Example.COM.:443')).toEqual({ kind: 'sub-domain', rest: 'example.com' })
    expect(specOf('*.EXAMPLE.CO.UK:443')).toEqual({ kind: 'sub-domain', rest: 'example.co.uk' })
    expect(specOf('*.COM:443')).toMatchObject({ kind: 'refused', why: 'public-suffix' })
    expect(specOf('*.GitHub.IO.:443')).toMatchObject({ kind: 'refused', why: 'public-suffix' })
  })

  it('is refused where a `*` is anywhere but the whole first label, and says the domain a wildcard could name', () => {
    expect(specOf('a.*.example.com:443')).toEqual({ kind: 'refused', why: 'star-misplaced', rest: 'example.com' })
    expect(specOf('*example.com:443')).toEqual({ kind: 'refused', why: 'star-misplaced', rest: '' })
    expect(specOf('**.example.com:443')).toEqual({ kind: 'refused', why: 'star-misplaced', rest: 'example.com' })
    expect(specOf('*.*.example.com:443')).toEqual({ kind: 'refused', why: 'star-misplaced', rest: 'example.com' })
    expect(specOf('ex*.example.com:443')).toEqual({ kind: 'refused', why: 'star-misplaced', rest: 'example.com' })
    expect(specOf('*.example.*:443')).toEqual({ kind: 'refused', why: 'star-misplaced', rest: '' })
    expect(specOf('*.*:443')).toEqual({ kind: 'refused', why: 'star-misplaced', rest: '' })
    expect(specOf('*.:443')).toEqual({ kind: 'refused', why: 'star-misplaced', rest: '' })
    expect(specOf('*..example.com:443')).toEqual({ kind: 'refused', why: 'star-misplaced', rest: '' })
  })

  it('is refused over a public suffix, by the whole list with the private section: a suffix of one label, of two, or one a service hands out', () => {
    expect(specOf('*.com:443')).toEqual({ kind: 'refused', why: 'public-suffix', rest: 'com' })
    expect(specOf('*.co.uk:443')).toEqual({ kind: 'refused', why: 'public-suffix', rest: 'co.uk' })
    expect(specOf('*.github.io:443')).toEqual({ kind: 'refused', why: 'public-suffix', rest: 'github.io' })
    expect(specOf('*.cloudfront.net:443')).toEqual({ kind: 'refused', why: 'public-suffix', rest: 'cloudfront.net' })
    expect(specOf('*.vercel.app:443')).toEqual({ kind: 'refused', why: 'public-suffix', rest: 'vercel.app' })
    expect(specOf('*.s3.amazonaws.com:443')).toEqual({ kind: 'refused', why: 'public-suffix', rest: 's3.amazonaws.com' })
  })

  it('is refused over an address, and over a name of one label or none', () => {
    expect(specOf('*.93.184.216.34:443')).toEqual({ kind: 'refused', why: 'address', rest: '93.184.216.34' })
    expect(specOf('*.127.0.0.1:443')).toEqual({ kind: 'refused', why: 'address', rest: '127.0.0.1' })
    expect(specOf('*.localhost:443')).toEqual({ kind: 'refused', why: 'one-label', rest: 'localhost' })
    expect(specOf('*.internal:443')).toEqual({ kind: 'refused', why: 'one-label', rest: 'internal' })
    expect(specOf('*.test:443')).toEqual({ kind: 'refused', why: 'one-label', rest: 'test' })
    expect(specOf('*:443')).toEqual({ kind: 'any' })
  })
})

describe('the host of a pattern, over what is not a name', () => {
  it('is refused where the domain after `*.` is no name a browser can ask for', () => {
    expect(specOf('*.-a.example.com:443')).toEqual({ kind: 'refused', why: 'not-a-name', rest: '-a.example.com' })
    expect(specOf('*.exa mple.com:443')).toEqual({ kind: 'refused', why: 'not-a-name', rest: 'exa mple.com' })
  })
})

describe('capabilitiesRule, where a host of a connect or a send writes "*"', () => {
  /** orivon.json as a person writes it: every list item on a line of its own, so each finding names its own line. */
  const text = (capabilities: unknown): string => JSON.stringify({ capabilities }, null, 2)
  const refused = (capabilities: unknown): ReturnType<typeof capabilitiesRule> => {
    const ctx = withRoot((manifest) => { manifest['capabilities'] = capabilities })
    return capabilitiesRule({ ...ctx, place: placeOf('orivon.json', () => text(capabilities)) })
  }
  const LISTS = [['net', 'https', 'connect'], ['net', 'tcp', 'connect'], ['net', 'udp', 'send']] as const
  const written = (path: readonly string[], patterns: string[]): unknown => {
    const [a, b, c] = path as [string, string, string]
    return { [a]: { [b]: { [c]: patterns } } }
  }

  it('takes a sub-domain wildcard in each list a host is written in, with any port the list takes', () => {
    for (const path of LISTS) {
      expect(refused(written(path, ['*.example.com:443', '*.example.co.uk:8000-8999', '*.rr3.example.net:*', '*:*', 'a.example.com:443'])), path.join('.')).toEqual([])
    }
  })

  it('refuses each refused host in each list, at the line of the file that writes it, with the words of its kind', () => {
    for (const path of LISTS) {
      const key = `capabilities.${path.join('.')}`
      const shape = written(path, ['a.example.com:443', 'a.*.example.com:443', '*.co.uk:443', '*.93.184.216.34:443', '*.localhost:443', '*example.com:6697'])
      expect(refused(shape), key).toEqual([
        problem('orivon.json:7', words.hostStarMisplaced(`${key}[1]`, 'a.*.example.com:443', '*.example.com:443')),
        problem('orivon.json:8', words.hostPublicSuffix(`${key}[2]`, '*.co.uk:443', 'co.uk', '*.example.co.uk:443')),
        problem('orivon.json:9', words.hostAddressAfterStar(`${key}[3]`, '*.93.184.216.34:443', '93.184.216.34', '443')),
        problem('orivon.json:10', words.hostOneLabelAfterStar(`${key}[4]`, '*.localhost:443', 'localhost')),
        problem('orivon.json:11', words.hostStarMisplaced(`${key}[5]`, '*example.com:6697', '*.example.com:6697'))
      ])
    }
  })

  it('names the pattern as written, the key and index, what is wrong and what to write instead', () => {
    const [star, suffix, address, label] = refused(written(LISTS[0], ['a.*.example.com:443', '*.github.io:443', '*.127.0.0.1:443', '*.internal:443'])).map((found) => found.what)
    expect(star).toBe('capabilities.net.https.connect[0] is "a.*.example.com:443", and a "*" in a host is only the whole first label, written once, as in "*.example.com": Orivon refuses the whole manifest for any other, so write "*.example.com:443", which reaches every name under its domain, or name each host in full')
    expect(suffix).toBe('capabilities.net.https.connect[1] is "*.github.io:443", and "github.io" is a public suffix, shared by every site under it: Orivon refuses the whole manifest for a "*." over one, so write the domain you reach, such as "*.example.github.io:443", or name each host in full')
    expect(address).toBe('capabilities.net.https.connect[2] is "*.127.0.0.1:443", and "*." goes before a domain name, not an address: Orivon refuses the whole manifest for it, so write the address itself, "127.0.0.1:443"')
    expect(label).toBe('capabilities.net.https.connect[3] is "*.internal:443", and the name after "*." needs two labels or more, as in "*.example.com", where "internal" has fewer: Orivon refuses the whole manifest for it, so name each host in full')
  })

  it('refuses a pattern in any case or with a root dot as it refuses the same one in lower case', () => {
    const [found] = refused(written(LISTS[0], ['*.Co.UK.:443']))
    expect(found).toEqual(problem('orivon.json:6', words.hostPublicSuffix('capabilities.net.https.connect[0]', '*.Co.UK.:443', 'co.uk', '*.example.co.uk:443')))
  })

  it('leaves what is not a host pattern, and a list of something else, to the browser', () => {
    expect(refused(written(LISTS[0], ['*.co.uk', 7 as never, null as never]))).toEqual([])
    expect(refused({ net: { https: { connect: '*.co.uk:443' }, tcp: { connect: { 0: '*.co.uk:443' } } } })).toEqual([])
    expect(refused({ net: { tcp: { listen: { local: ['*.co.uk:443'] } }, udp: { bind: { local: ['*.co.uk:443'] } } } }).map((found) => found.what)).toEqual([])
    expect(refused({ web: { embed: { origins: ['*.co.uk:443'] } } })).toEqual([])
  })

  it('reports each finding beside a "*" in a listen, in the order the lists are read', () => {
    const both = refused({ net: { tcp: { connect: ['*.co.uk:443'], listen: { local: ['*'] } }, https: { connect: ['*.com:443'] } } })
    expect(both.map((found) => found.what.split(' ')[0])).toEqual([
      'capabilities.net.tcp.listen.local[0]',
      'capabilities.net.https.connect[0]',
      'capabilities.net.tcp.connect[0]'
    ])
  })
})

describe('the Orivon this SDK is synced to', () => {
  it('reads a sub-domain wildcard as the SDK does: the four refusals it records are the shapes refused above, and no sub-glob is refused as such', () => {
    const newest = (loadCompat().at(-1)?.commit ?? '').slice(0, 9)
    const reader = readFileSync(join(REPO_ROOT, 'scripts/sync/compat-inputs', newest, 'capabilities.ts'), 'utf8')
    for (const reason of ['misplaced-wildcard', 'wildcard-over-public-suffix', 'wildcard-over-address', 'wildcard-over-single-label']) expect(reader, reason).toContain(`case '${reason}':`)
    expect(reader).not.toContain("case 'sub-glob':")
  })
})

describe('the words of a refused host', () => {
  it('end where the person is told what to write, with no other sentence beside it', () => {
    for (const what of [
      words.hostStarMisplaced('p', 'a.*.b.c:1', '*.b.c:1'),
      words.hostPublicSuffix('p', '*.co.uk:1', 'co.uk', '*.example.co.uk:1'),
      words.hostAddressAfterStar('p', '*.1.2.3.4:1', '1.2.3.4', '1'),
      words.hostOneLabelAfterStar('p', '*.lan:1', 'lan'),
      words.hostNotANameAfterStar('p', '*.-a.b:1', '-a.b')
    ]) {
      expect(what).not.toMatch(/\.$/)
      expect(what).toContain('Orivon refuses the whole manifest')
    }
  })
})
