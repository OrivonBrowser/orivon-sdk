import { describe, expect, it } from 'vitest'
import type { Config } from '../src/config.ts'
import { addressesOf, buildListingDraft, grantsOf, pictureSources } from '../src/listing.ts'
import type { DraftInput } from '../src/listing.ts'
import { REASONS, checkListing } from '../src/synced-store/listing-schema.js'
import * as words from '../src/words.ts'
import { goodManifest } from './support.ts'

const CID = 'bafybeifw6mcwovz5xt3mwlypdavypoevacb6hrtc3hxps2z3vq3q7r2gbq'
const HASH = `sha256:${'ab'.repeat(32)}`
const LISTING = { title: 'Acme names', description: 'Resolves .acme names.', git: 'https://example.com/acme/names.git', license: 'MIT' }

function input (config: Partial<Config> = {}, manifest = goodManifest()): DraftInput {
  return { config: { sdk: 1, site: 'site', out: 'out', listing: LISTING, ...config }, manifest, pack: { cid: CID, bundleHash: HASH }, interactionsId: 1, sdkVersion: '1.2.3' }
}

describe('grantsOf', () => {
  it('names a capability by the place that asks for it: a flag that is set, a list that is not empty, or a section that is there', () => {
    expect(grantsOf({ capabilities: {} })).toEqual([])
    expect(grantsOf({ capabilities: { id: {}, secrets: {}, media: { camera: true, microphone: false }, clipboard: { read: true }, trust: { score: true } } })).toEqual(['id', 'media.camera', 'clipboard.read', 'secrets', 'trust.score'])
    expect(grantsOf({ capabilities: { net: { tcp: { connect: ['a:1'], listen: { local: ['1'] } }, https: { connect: [] }, udp: { send: ['b:2'] } }, web: { contexts: ['https://a'], embed: { origins: ['https://b'] } }, fs: { quotaBytes: 1 }, devices: { hid: [{ vendorId: 1 }] } } }))
      .toEqual(['tcp.connect', 'tcp.listen.local', 'udp.send', 'fs', 'web.context', 'web.embed', 'devices.hid'])
    expect(grantsOf({ capabilities: { integrations: { list: true }, install: { id: true } } })).toEqual(['integrations.list', 'install.id'])
  })

  it('adds the standards the manifest lists after the kinds, once each, and ignores what is not text', () => {
    expect(grantsOf({ capabilities: { id: {} }, standards: ['ETH_NET_0_1_READONLY', 7, 'ETH_NET_0_1_READONLY', 'TRADE_0_1@bisq.eth'] })).toEqual(['id', 'ETH_NET_0_1_READONLY', 'TRADE_0_1@bisq.eth'])
  })

  it('reads a manifest with no capabilities, or capabilities of the wrong kind, as asking for nothing', () => {
    expect(grantsOf({})).toEqual([])
    expect(grantsOf({ capabilities: 4 })).toEqual([])
    expect(grantsOf({ capabilities: { net: 'all' } })).toEqual([])
  })
})

describe('addressesOf', () => {
  it('keys an address by its own protocol, and a file of the bundle by the bundle\'s CID', () => {
    expect(addressesOf('https://example.com/a.png', CID)).toEqual({ https: 'https://example.com/a.png' })
    expect(addressesOf(`ipfs://${CID}/a.png`, CID)).toEqual({ ipfs: `ipfs://${CID}/a.png` })
    expect(addressesOf('ethfs:0x0000000000000000000000000000000000000001', CID)).toEqual({ ethfs: 'ethfs:0x0000000000000000000000000000000000000001' })
    expect(addressesOf('shots/one.png', CID)).toEqual({ ipfs: `ipfs://${CID}/shots/one.png` })
  })
})

describe('pictureSources', () => {
  it('takes the picture of the project, else the first integration\'s icon, and each screenshot after it', () => {
    expect(pictureSources(input().config, goodManifest())).toEqual([{ field: 'picture', value: 'icon.svg' }])
    expect(pictureSources(input({ listing: { ...LISTING, picture: 'art/p.png', screenshots: ['a.png', 'https://example.com/b.png'] } }).config, goodManifest())).toEqual([
      { field: 'picture', value: 'art/p.png' }, { field: 'screenshots[0]', value: 'a.png' }, { field: 'screenshots[1]', value: 'https://example.com/b.png' }
    ])
    const bare = { ...goodManifest(), integrations: [{ type: 'search' }] }
    expect(pictureSources(input().config, bare)).toEqual([])
  })
})

describe('buildListingDraft', () => {
  it('builds the listing the Store documents, with its keys in the order it documents them', () => {
    const draft = buildListingDraft(input())
    expect(Object.keys(draft)).toEqual(['schema', 'title', 'description', 'picture', 'download', 'git', 'reproduce', 'pkg-hash', 'interactionsId', 'package', 'version', 'types', 'license'])
    expect(draft).toMatchObject({
      schema: 'orv.store.integration/1',
      title: 'Acme names',
      picture: { ipfs: `ipfs://${CID}/icon.svg` },
      download: { ipfs: `ipfs://${CID}` },
      'pkg-hash': HASH,
      interactionsId: 1,
      package: 'com.example.acme-names',
      version: '1.0.0',
      types: ['name-resolution'],
      license: 'MIT'
    })
    expect(checkListing(JSON.stringify(draft))).toMatchObject({ ok: true })
  })

  it('writes the reproduce line from the repository, the version, this tool and what pack printed, unless the project says its own', () => {
    expect(buildListingDraft(input())['reproduce']).toBe(words.listingReproduce(LISTING.git, '1.0.0', '1.2.3', CID, HASH))
    expect(words.listingReproduce(LISTING.git, '1.0.0', '1.2.3', CID, HASH)).toBe(`git clone ${LISTING.git} && git checkout v1.0.0 && npx @orivon/sdk@1.2.3 hash && npx @orivon/sdk@1.2.3 pack  # CID ${CID}, pkg-hash ${HASH}`)
    expect(buildListingDraft(input({ listing: { ...LISTING, reproduce: 'make it' } }))['reproduce']).toBe('make it')
    expect(buildListingDraft(input({ listing: { title: 'T' } }))).not.toHaveProperty('reproduce')
  })

  it('adds the Swarm address of the bundle beside the IPFS one, the changelog, the screenshots and the grants when there are any', () => {
    const manifest = { ...goodManifest(), capabilities: { id: {} }, standards: ['ETH_NET_0_1_READONLY'] }
    const draft = buildListingDraft(input({ listing: { ...LISTING, bzz: `bzz://${'a'.repeat(64)}`, changelog: 'First.', screenshots: ['one.png'] } }, manifest))
    expect(draft).toMatchObject({
      download: { ipfs: `ipfs://${CID}`, bzz: `bzz://${'a'.repeat(64)}` },
      grants: ['id', 'ETH_NET_0_1_READONLY'],
      screenshots: [{ ipfs: `ipfs://${CID}/one.png` }],
      changelog: 'First.'
    })
    expect(checkListing(JSON.stringify(draft))).toMatchObject({ ok: true })
  })

  it('names the members, kind and name, when the manifest holds more than one integration', () => {
    const manifest = { ...goodManifest(), integrations: [{ type: 'name-resolution', id: 'a', name: 'A names', icon: 'a.svg' }, { type: 'search', id: 'b' }, { type: 'search', name: 'C' }] }
    const draft = buildListingDraft(input({}, manifest))
    expect(draft['types']).toEqual(['name-resolution', 'search'])
    expect(draft['members']).toEqual([{ type: 'name-resolution', name: 'A names' }, { type: 'search', name: 'b' }, { type: 'search', name: 'C' }])
    expect(checkListing(JSON.stringify(draft))).toMatchObject({ ok: true })
  })

  it('takes the title from the manifest when the project names none, and leaves out what it does not have so the reader names it', () => {
    const draft = buildListingDraft(input({ listing: {} }))
    expect(draft['title']).toBe('Acme names')
    expect(draft).not.toHaveProperty('description')
    expect(draft).not.toHaveProperty('git')
    expect(checkListing(JSON.stringify(draft))).toEqual({ ok: false, reason: 'missing-key', field: 'description' })
  })

  it('makes a listing the reader refuses for a manifest with no integration, or one that is not a package name', () => {
    const pictured = { listing: { ...LISTING, picture: 'icon.svg' } }
    expect(checkListing(JSON.stringify(buildListingDraft(input(pictured, { ...goodManifest(), integrations: [] }))))).toEqual({ ok: false, reason: 'bad-types', field: 'types' })
    expect(checkListing(JSON.stringify(buildListingDraft(input(pictured, { ...goodManifest(), id: 'orivon.mine' }))))).toEqual({ ok: false, reason: 'bad-package', field: 'package' })
  })

  it('carries the id the person gave', () => {
    expect(buildListingDraft({ ...input(), interactionsId: 42 })['interactionsId']).toBe(42)
  })
})

describe('the words of a refusal', () => {
  it('has a sentence for every reason the Store\'s reader can give, so a reader that learns a new one fails here', () => {
    const reasons: readonly string[] = REASONS
    expect(reasons.filter((reason) => words.LISTING_REASONS[reason] === undefined)).toEqual([])
    expect(Object.keys(words.LISTING_REASONS).filter((reason) => !reasons.includes(reason))).toEqual([])
  })

  it('names the reason, the field and what to do, and says plainly when it has no sentence for a reason', () => {
    expect(words.listingRefused('missing-key', 'git')).toBe(`the Store's reader refuses it: missing-key (git): ${words.LISTING_REASONS['missing-key'] as string}`)
    expect(words.listingRefused('brand-new', 'x')).toBe('the Store\'s reader refuses it: brand-new (x): The Store would not show it (brand-new).')
  })
})
