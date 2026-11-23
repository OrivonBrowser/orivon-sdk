import { describe, expect, it } from 'vitest'
import { warning } from '../src/findings.ts'
import { feedFileRule } from '../src/rules/feed-file.ts'
import { MANIFEST_PATH } from '../src/site.ts'
import * as words from '../src/words.ts'
import { olderEntry, withEntry } from './support.ts'

const FEED = '{"format":"orivon-catalogue/1","name":"Acme","entries":[]}\n'
const EDITED = '{"format":"orivon-catalogue/1","name":"Acme","entries":[1]}\n'
// Printed by Kubo for FEED: `ipfs add -n -Q --cid-version 1` and `ipfs add -n -Q`.
const FEED_V1 = 'bafkreigvyhxlqn4ibss5rawjhnm2h6tpw7tivccvdjr5cizi3j3a2mh2wa'
const FEED_V0 = 'QmUm5XubXGsCKwio2nuuRfDNjrhQnwJF3kmL72h8AE7bzv'
const EDITED_V1 = 'bafkreiekaggzr7rwikhul4qfiolqlt7kw4ixzsbscauel2c3ohjuj5rolu'
const AT = 'integrations[0]'

const catalogue = (feed: string) => (entry: Record<string, unknown>): void => {
  for (const key of Object.keys(entry)) delete entry[key]
  Object.assign(entry, { type: 'catalogue', id: 'c', name: 'C', feed })
}
const run = async (feed: string, files: Record<string, string>, options: Parameters<typeof withEntry>[2] = {}) => {
  const ec = withEntry(catalogue(feed), files, options)
  return await feedFileRule(ec.ctx, [ec])
}
const stale = (feed: string, version: 0 | 1, ...held: [string, string][]) => warning(MANIFEST_PATH, words.feedStale(AT, feed, version, held.map(([path, cid]) => ({ path, cid }))))

describe('a catalogue whose feed names a file the folder no longer holds', () => {
  it('says nothing when the feed is the identifier of the folder\'s feed file', async () => {
    expect(await run(`ipfs://${FEED_V1}`, { 'catalogue.json': FEED })).toEqual([])
  })

  it('warns with both identifiers when the file was edited and the feed was not', async () => {
    expect(await run(`ipfs://${FEED_V1}`, { 'catalogue.json': EDITED })).toEqual([stale(`ipfs://${FEED_V1}`, 1, ['catalogue.json', EDITED_V1])])
    expect(words.feedStale(AT, `ipfs://${FEED_V1}`, 1, [{ path: 'catalogue.json', cid: EDITED_V1 }])).toBe(`${AT}.feed is "ipfs://${FEED_V1}", and catalogue.json, the feed file of this folder, is ipfs://${EDITED_V1}, as ipfs add --cid-version 1 prints it: set feed to the one you publish, then run orivon-sdk hash`)
  })

  it('compares in the form the feed is written in: a CIDv0 feed against the CIDv0 of the file', async () => {
    expect(await run(`ipfs://${FEED_V0}`, { 'catalogue.json': FEED })).toEqual([])
    expect(await run(`ipfs://${FEED_V0}`, { 'catalogue.json': EDITED })).toHaveLength(1)
  })

  it('says nothing for a feed kept elsewhere, a folder with no file in the feed\'s format and a file that is no feed', async () => {
    expect(await run(`ipfs://${FEED_V1}`, {})).toEqual([])
    expect(await run(`ipfs://${FEED_V1}`, { 'other.json': '{"format":"something-else/1"}', 'notes.json': 'not json', 'catalogue.txt': FEED })).toEqual([])
  })

  it('takes any of several feed files and names every one when none matches', async () => {
    expect(await run(`ipfs://${FEED_V1}`, { 'a.json': EDITED, 'b/feed.json': FEED })).toEqual([])
    expect(await run(`ipfs://${FEED_V1}`, { 'a.json': EDITED, 'b/feed.json': EDITED.replace('Acme', 'Beta') })).toHaveLength(1)
    const [finding] = await run(`ipfs://${FEED_V1}`, { 'a.json': EDITED, 'b/feed.json': EDITED.replace('Acme', 'Beta') })
    expect(finding?.what).toContain('no feed file of this folder is that: a.json is ipfs://')
    expect(finding?.what).toContain(', b/feed.json is ipfs://')
  })

  it('leaves the rule off for an entry that is no catalogue, a feed that is not an ipfs:// address and a target that records no table', async () => {
    const ec = withEntry((entry) => { entry['feed'] = `ipfs://${FEED_V1}` }, { 'catalogue.json': EDITED })
    expect(await feedFileRule(ec.ctx, [ec])).toEqual([])
    expect(await run('https://acme.org/c.json', { 'catalogue.json': EDITED })).toEqual([])
    const old = olderEntry()
    delete old.feedRule
    expect(await run(`ipfs://${FEED_V1}`, { 'catalogue.json': EDITED }, { target: old })).toEqual([])
  })

  it('reads a feed file no larger than the install reads', async () => {
    const big = `{"format":"orivon-catalogue/1","name":"${'a'.repeat(1_048_576)}"}`
    expect(await run(`ipfs://${FEED_V1}`, { 'catalogue.json': big })).toEqual([])
  })
})
