import { describe, expect, it } from 'vitest'
import { problem } from '../src/findings.ts'
import { addressRule, feedRules, ipfsCid } from '../src/rules/address.ts'
import { typeRules } from '../src/rules/types.ts'
import { MANIFEST_PATH } from '../src/site.ts'
import * as words from '../src/words.ts'
import { REAL, withEntry } from './support.ts'

const bad = (what: string): ReturnType<typeof problem>[] => [problem(MANIFEST_PATH, what)]
const AT = 'integrations[0]'
const CID = 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi'
const CID_V0 = 'QmT78zSuBmuS4z925WZfrqQ1qHaJ56DQaTfyMUF7F8ff5o'
const entryOf = (fields: Record<string, unknown>) => (entry: Record<string, unknown>): void => {
  for (const key of Object.keys(entry)) delete entry[key]
  Object.assign(entry, fields)
}
const score = (address: unknown) => entryOf({ type: 'web3-score', id: 's', name: 'S', address })
const catalogue = (feed: unknown) => entryOf({ type: 'catalogue', id: 'c', name: 'C', feed })

describe('a score provider\'s address, as the browser\'s manifest reader holds it', () => {
  it('takes an ipfs:// address of either CID form, an ENS name and an https address', () => {
    for (const address of [`ipfs://${CID}`, `ipfs://${CID_V0}`, 'scores.acme.eth', 'acme.eth', 'https://acme.org/score', 'https://acme.org']) expect(typeRules(withEntry(score(address))), address).toEqual([])
  })

  it('refuses an empty address, http, a bare host, ipfs:// with no CID and a name that is no ENS name, in the browser\'s words', () => {
    for (const address of ['', 'http://acme.org/score', 'acme.org', 'acme.org/score', 'ipfs://notacid', 'ipfs://scores.acme.eth', 'ipns://k51qzi5uqu5dgtwmsgn9hnlo4oj2zkg6dealewvsaq9h9gwd454si59i0vpl0s', 'scores.acme.com', 'ftp://acme.org']) {
      expect(typeRules(withEntry(score(address))), address).toEqual(bad(`${AT}.address must be an ipfs:// address, an ENS name or an https: URL, got ${JSON.stringify(address)}`))
    }
  })

  it('applies the https rule to an https address: user name, white space, a length over the table\'s', () => {
    expect(typeRules(withEntry(score('https://user@acme.org/score')))).toEqual(bad(words.addressRefused(`${AT}.address`, 'https://user@acme.org/score')))
    expect(typeRules(withEntry(score('https://acme.org/a b')))).toHaveLength(1)
    const { maxLength } = REAL.httpsUrlRule as { maxLength: number }
    expect(typeRules(withEntry(score(`https://a.b/${'x'.repeat(maxLength)}`)))).toHaveLength(1)
  })

  it('takes an ENS name only up to the length the table holds', () => {
    const { maxEthName } = REAL.addressRule as { maxEthName: number }
    const name = (length: number): string => `${'a.'.repeat(Math.floor((length - 3) / 2))}${length % 2 === 0 ? 'a' : ''}eth`
    expect(name(maxEthName)).toHaveLength(maxEthName)
    expect(typeRules(withEntry(score(name(maxEthName))))).toEqual([])
    expect(typeRules(withEntry(score(name(maxEthName + 1))))).toHaveLength(1)
  })

  it('refuses an address that is no string, as the browser does, and says nothing of an absent one', () => {
    expect(typeRules(withEntry(score(7)))).toEqual(bad(words.mustBeString(`${AT}.address`, 7)))
    expect(addressRule(withEntry(score(undefined)), 'address')).toEqual([])
  })

  it('leaves the rule off for an entry synced before the table held it', () => {
    const old = { ...REAL }
    delete old.addressRule
    expect(typeRules(withEntry(score(''), {}, { target: old }))).toEqual([])
  })
})

describe('a catalogue\'s feed is read only as ipfs:// and a content identifier', () => {
  it('takes ipfs:// and a CID of either form', () => {
    for (const feed of [`ipfs://${CID}`, `ipfs://${CID_V0}`]) expect(typeRules(withEntry(catalogue(feed))), feed).toEqual([])
  })

  it('refuses a name or a web address the manifest reader takes, in the words of the install, and the form it takes for neither in the reader\'s own', () => {
    for (const feed of ['https://acme.org/catalogue.json', 'catalogue.acme.eth']) {
      expect(typeRules(withEntry(catalogue(feed))), feed).toEqual(bad(words.feedNotContentAddressed(AT, feed, (REAL.feedRule as { refusal: string }).refusal)))
    }
    for (const feed of ['', 'ipfs://notacid', 'ipns://k51qzi5uqu5dgtwmsgn9hnlo4oj2zkg6dealewvsaq9h9gwd454si59i0vpl0s', 'http://acme.org/c.json', 'ipfs://catalogue.acme.eth']) {
      expect(typeRules(withEntry(catalogue(feed))), feed).toEqual(bad(`${AT}.feed must be an ipfs:// address, an ENS name or an https: URL, got ${JSON.stringify(feed)}`))
    }
  })

  it('prints the browser\'s sentence as the install gives it', () => {
    expect(words.feedNotContentAddressed(`${AT}`, 'https://a.b/c.json', "This catalogue's feed is not at a content address.")).toBe(`${AT}.feed is "https://a.b/c.json", which the install refuses: This catalogue's feed is not at a content address.`)
  })

  it('leaves the install\'s rule off for an entry synced before the table held it, and keeps the manifest reader\'s', () => {
    const old = { ...REAL }
    delete old.feedRule
    expect(typeRules(withEntry(catalogue('https://acme.org/c.json'), {}, { target: old }))).toEqual([])
    expect(typeRules(withEntry(catalogue(''), {}, { target: old }))).toHaveLength(1)
    expect(feedRules(withEntry(catalogue(7)))).toEqual(bad(words.mustBeString(`${AT}.feed`, 7)))
  })
})

describe('ipfsCid', () => {
  it('reads the CID and its version out of an ipfs:// address, and nothing out of another form', () => {
    const rule = REAL.addressRule as NonNullable<typeof REAL.addressRule>
    expect(ipfsCid(`ipfs://${CID}`, rule)).toEqual({ cid: CID, version: 1 })
    expect(ipfsCid(`ipfs://${CID_V0}`, rule)).toEqual({ cid: CID_V0, version: 0 })
    expect(ipfsCid(`ipfs://${CID}/index.html`, rule)).toBeUndefined()
    expect(ipfsCid(CID, rule)).toBeUndefined()
    expect(ipfsCid('ipfs://b', rule)).toBeUndefined()
  })
})
