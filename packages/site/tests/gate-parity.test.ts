import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { corpus, fuzz, rungs } from './gate-corpus.ts'
import { CID, KEY, at, escaped, sharedCore } from './gate-harness.ts'

// Orivon's own parser reads every link the gate emits. These tests import it from an Orivon checkout: the one `ORIVON_MVP_ROOT`
// names, else `~/git/orivon-mvp`. Without a checkout the file is skipped and the run says so; a later step replaces the import
// with test vectors that the sync brings.

const ROOT = process.env['ORIVON_MVP_ROOT'] ?? join(homedir(), 'git', 'orivon-mvp')
const PARSER = join(ROOT, 'src', 'main', 'launch', 'orivon-link.ts')
const found = existsSync(PARSER)
const PREFIX = 'orivon:open?u='

type Parse = (text: string) => { target: string, flavour?: string } | undefined

let parse: Parse
const core = sharedCore()

/** What the browser's parser says of the plain, once-encoded link for `target`: its target, or undefined when it refuses. */
function plain (target: string): string | undefined {
  try { return parse(`${PREFIX}${encodeURIComponent(target)}`)?.target } catch { return undefined }
}

/** The parser's own words for one target, as the gate must reproduce them: the link of the first form it accepts. */
function firstAccepted (target: string): { index: number, target: string | undefined } {
  const forms = rungs(target)
  const index = forms.findIndex((form) => plain(form) !== undefined)
  return { index, target: index === -1 ? undefined : plain(forms[index] as string) }
}

describe.skipIf(!found)(`the gate and the browser's parser (${found ? 'checkout found' : 'no Orivon checkout: set ORIVON_MVP_ROOT'})`, () => {
  beforeAll(async () => {
    parse = ((await import(/* @vite-ignore */ pathToFileURL(PARSER).href)) as { parseOrivonLink: Parse }).parseOrivonLink
  })

  it('reads the parser it was given: a plain link opens and a refused one does not', () => {
    expect(parse(`${PREFIX}vitalik.eth`)).toEqual({ target: 'vitalik.eth' })
    expect(parse(`${PREFIX}https%3A%2F%2Fexample.com`)).toBeUndefined()
    expect(parse(`${PREFIX}vitalik.eth%2Fa%252Fb`)).toBeUndefined()
  })

  it('parses every link the gate emits back to the very target the link carries', () => {
    let emitted = 0
    const wrong: string[] = []
    for (const target of [...corpus(), ...fuzz(5000)]) {
      const link = core.linkFor(target)
      if (link === undefined) continue
      emitted += 1
      const carried = decodeURIComponent(link.slice(PREFIX.length))
      const read = parse(link)
      if (read?.target !== carried || 'flavour' in (read ?? {})) wrong.push(`${target.slice(0, 80)}: gate ${carried.slice(0, 80)}, parser ${JSON.stringify(read)?.slice(0, 80)}`)
    }
    expect(wrong.slice(0, 5)).toEqual([])
    expect(emitted).toBeGreaterThan(10000)
  })

  it('declines a target only when the parser refuses every form of it, and degrades no further than the parser makes it', () => {
    const wrong: string[] = []
    let declined = 0
    let degraded = 0
    for (const target of [...corpus(), ...fuzz(5000)]) {
      const link = core.linkFor(target)
      const expected = firstAccepted(target)
      if (link === undefined) {
        declined += 1
        if (expected.index !== -1) wrong.push(`declined ${target.slice(0, 80)}, but the parser reads form ${String(expected.index)}`)
      } else {
        if (expected.index > 0) degraded += 1
        if (parse(link)?.target !== expected.target) wrong.push(`${target.slice(0, 80)}: parser reads ${String(expected.target).slice(0, 80)} from the first form it accepts, the gate linked ${decodeURIComponent(link.slice(PREFIX.length)).slice(0, 80)}`)
      }
    }
    expect(wrong.slice(0, 5)).toEqual([])
    expect(declined).toBeGreaterThan(1000)
    expect(degraded).toBeGreaterThan(1000)
  })

  it('refuses nothing the parser takes and takes nothing it refuses, over each of the rules in turn', () => {
    const cases: Array<[string, string]> = [
      ['an escaped slash in the query', 'vitalik.eth/a?next=%2Fhome'],
      ['an escaped backslash in the fragment', 'vitalik.eth/a#x%5cy'],
      ['a literal backslash in the query', 'vitalik.eth/a?x=\\'],
      ['a literal backslash in the path', 'vitalik.eth/a\\b'],
      ['a dot segment', 'vitalik.eth/a/../b'],
      ['an escaped dot segment', 'vitalik.eth/%2e%2E/b'],
      ['a dot-only segment that is not one', 'vitalik.eth/a..b/.c/d.'],
      ['a bidirectional override in the path', 'vitalik.eth/a\u202eb'],
      ['an unassigned code point in the query', 'vitalik.eth/a?x=\u0378'],
      ['a letter with an accent in the path', 'vitalik.eth/caf\u00e9'],
      ['a space', 'vitalik.eth/a b'],
      ['a quote', 'vitalik.eth/a"b'],
      ['an ipfs name with a dot', `ipfs://${CID}.x/a`],
      ['an ipns name', `ipns://${KEY}/a?b=c#d`],
      ['a name of 254 letters', `ipfs://${'a'.repeat(254)}`],
      ['a name of 253 letters', `ipfs://${'a'.repeat(253)}`],
      ['a label of 64 letters', `${'a'.repeat(64)}.eth`],
      ['a label of 63 letters', `${'a'.repeat(63)}.eth`],
      ['a name in capitals', 'VITALIK.ETH/Path'],
      ['a link of exactly 2048 characters', `vitalik.eth/${'-'.repeat(2020)}`],
      ['a link of 2049 characters', `vitalik.eth/${'-'.repeat(2021)}`]
    ]
    for (const [name, target] of cases) {
      const link = core.linkFor(target)
      expect(link === undefined ? undefined : parse(link)?.target, name).toBe(firstAccepted(target).target)
    }
  })

  it('maps a gateway host to a name the parser takes, and only to one', () => {
    const labels = ['vitalik', 'a', 'a-b', 'a_b', '-a', 'a-', 'xn--n3h', 'xn--', 'www.vitalik', 'blog.vitalik', '0x', 'A', `${'a'.repeat(63)}`, `${'a'.repeat(64)}`, 'a..b', '1', 'my.site']
    const wrong: string[] = []
    for (const label of labels) {
      for (const suffix of ['eth.limo', 'eth.link', 'eth']) {
        let location
        try { location = at(`https://${label}.${suffix}/x?y=1#z`) } catch { continue }
        const target = core.targetOf(location, {})
        const expected = plain(`${label.toLowerCase()}.eth`) !== undefined
        if ((target !== undefined) !== expected) wrong.push(`${label}.${suffix}: gate ${String(target)}, parser name ${String(plain(`${label.toLowerCase()}.eth`))}`)
      }
    }
    expect(wrong).toEqual([])
  })

  it('maps a gateway address to a name the parser takes, for each kind of gateway', () => {
    for (const address of [
      `https://${CID}.ipfs.dweb.link/a?b=c#d`, `https://${KEY}.ipns.dweb.link/a`, 'https://docs-ipfs-tech.ipns.dweb.link/', `https://ipfs.io/ipfs/${CID}/a/b?x=1`,
      `http://127.0.0.1:8080/ipns/${KEY}/x#y`, 'https://gateway.example/ipns/docs.ipfs.tech/a', 'https://vitalik.eth.limo/blog?x=1', 'https://www.vitalik.eth.link/',
      `https://ipfs.io/ipfs/${escaped(CID, [3])}/a/b?x=1#k`, `https://ipfs.io/ipfs/${escaped(CID, [3])}`, `http://127.0.0.1:8080/ipns/${escaped(KEY, [4])}/x#y`,
      'https://gateway.example/ipns/docs%2eipfs%2Etech/a', 'https://gateway.example/ipns/name%2eeth/a?x=1'
    ]) {
      const target = core.targetOf(at(address), {})
      expect(target, address).toBeDefined()
      const link = core.linkFor(target as string)
      expect(link, address).toBeDefined()
      expect(parse(link as string)?.target, address).toBe(firstAccepted(target as string).target)
      expect(plain(core.nameOf(target as string)), address).toBeDefined()
    }
  })

  it('is given, for each target the gate links, a download value the parser reads as the name and the path alone', () => {
    let seen = 0
    const wrong: string[] = []
    for (const target of [...corpus(), ...fuzz(5000)]) {
      const link = core.linkFor(target)
      if (link === undefined) continue
      const address = core.downloadFor(link)
      const value = decodeURIComponent(address.slice(`${core.DOWNLOAD}#open=`.length))
      const carried = decodeURIComponent(link.slice(PREFIX.length))
      seen += 1
      const read = parse(`${PREFIX}${encodeURIComponent(value)}`)
      if (!address.startsWith(`${core.DOWNLOAD}#open=`) || /[?#]/.test(value) || !carried.startsWith(value) || read?.target !== value) wrong.push(`${target.slice(0, 80)}: value ${value.slice(0, 80)}, parser ${JSON.stringify(read)?.slice(0, 80)}`)
    }
    expect(wrong.slice(0, 5)).toEqual([])
    expect(seen).toBeGreaterThan(10000)
  })

  it('reads a declared address as the parser reads it', () => {
    for (const address of ['site.eth', 'Site.ETH', `ipfs://${CID}`, `ipns://${KEY}`, 'blog.site.eth']) {
      const target = core.targetOf(at('https://example.com/about?x=1#y'), { address })
      expect(target, address).toBeDefined()
      expect(plain(target as string), address).toBeDefined()
    }
  })
})
