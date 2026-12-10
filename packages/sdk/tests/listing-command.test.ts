import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { checkListing, MAX_LISTING_BYTES } from '../src/synced-store/listing-schema.js'
import { SDK_VERSION } from '../src/version.ts'
import * as words from '../src/words.ts'
import { project, run, temporary } from './bundle-support.ts'

vi.setConfig({ testTimeout: 60_000 })

const NO_ENV = { PATH: '/nonexistent' }
const LISTING = { title: 'Acme names', description: 'Resolves .acme names.', git: 'https://github.com/acme-names/names.git', license: 'MIT' }
const MANIFEST = {
  orivonApiVersion: 0,
  id: 'com.example.acme-names',
  name: 'Acme names',
  version: '1.0.0',
  entry: 'index.html',
  capabilities: {},
  integrations: [{ type: 'name-resolution', id: 'names', name: 'Acme names', namespaces: ['.acme'], codes: ['NAMES_0_3'], entry: 'index.html', icon: 'icon.svg' }]
}
const FILES = { 'index.html': '<title>Acme</title>\n', 'icon.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>\n' }

const draftOf = (root: string): Record<string, unknown> => JSON.parse(readFileSync(join(root, '.orivon', 'listing.draft.json'), 'utf8')) as Record<string, unknown>

/** A project of the sample bundle with the listing fields `listing` names, hashed and packed. */
async function packed (listing: object = LISTING, files: Record<string, string> = FILES): Promise<string> {
  const root = project(files, MANIFEST)
  writeFileSync(join(root, 'orivon.json'), JSON.stringify({ site: 'site', listing }))
  expect((await run(root, NO_ENV, 'hash')).code).toBe(0)
  expect((await run(root, NO_ENV, 'pack')).code).toBe(0)
  return root
}

const cidOf = (root: string): string => (JSON.parse(readFileSync(join(root, '.orivon', 'pack.json'), 'utf8')) as { cid: string }).cid

describe('listing', () => {
  it('writes the draft, says how much of the cap it takes and that the Store\'s reader accepts it, then what to do next', async () => {
    const root = await packed()
    const ran = await run(root, NO_ENV, 'listing')
    const cid = cidOf(root)
    const bytes = new TextEncoder().encode(JSON.stringify(draftOf(root))).length
    expect(ran.err).toEqual([])
    expect(ran.code).toBe(0)
    expect(ran.out).toEqual([
      `warning .orivon/listing.draft.json: ${words.listingInteractionsDefault}`,
      words.listingWrote('.orivon/listing.draft.json', bytes, MAX_LISTING_BYTES),
      words.listingAccepted,
      `In the Store's publish page, pick the folder site/ (the page must show CID ${cid}) and paste the draft's fields.`,
      words.KEEP_REMINDER
    ])
    expect(words.listingWrote('.orivon/listing.draft.json', 1234, MAX_LISTING_BYTES)).toBe('wrote .orivon/listing.draft.json · 1,234 of 24,575 bytes')
    expect(checkListing(readFileSync(join(root, '.orivon', 'listing.draft.json'), 'utf8'))).toMatchObject({ ok: true })
  })

  it('draws the draft from the manifest and pack.json: the package, the version, the types, the pkg-hash and the CID of the download', async () => {
    const root = await packed()
    await run(root, NO_ENV, 'listing')
    const pack = JSON.parse(readFileSync(join(root, '.orivon', 'pack.json'), 'utf8')) as { cid: string, bundleHash: string }
    expect(draftOf(root)).toMatchObject({
      package: 'com.example.acme-names',
      version: '1.0.0',
      types: ['name-resolution'],
      'pkg-hash': pack.bundleHash,
      download: { ipfs: `ipfs://${pack.cid}` },
      picture: { ipfs: `ipfs://${pack.cid}/icon.svg` },
      interactionsId: 1
    })
  })

  it('warns about a placeholder repository address and still writes the draft, in a draft whose reproduce line clones that address', async () => {
    const placeholder = 'https://example.com/replace-with-your-repository.git'
    const root = await packed({ ...LISTING, git: placeholder })
    const ran = await run(root, NO_ENV, 'listing', '--interactions-id', '1')
    expect(ran.code).toBe(0)
    expect(ran.out[0]).toBe(`warning orivon.json: ${words.gitPlaceholder(placeholder)}`)
    expect(ran.out).toContain(words.listingAccepted)
    expect(existsSync(join(root, '.orivon', 'listing.draft.json'))).toBe(true)
    const none = await run(await packed(), NO_ENV, 'listing', '--interactions-id', '1')
    expect(none.out.some((line) => line.startsWith('warning'))).toBe(false)
  })

  it('writes a reproduce line that clones the tag into a folder and builds inside it', async () => {
    const root = await packed()
    await run(root, NO_ENV, 'listing')
    const pack = JSON.parse(readFileSync(join(root, '.orivon', 'pack.json'), 'utf8')) as { cid: string, bundleHash: string }
    expect(draftOf(root)['reproduce']).toBe(`git clone --branch v1.0.0 ${LISTING.git} com.example.acme-names && cd com.example.acme-names && npx @orivon/sdk@${SDK_VERSION} hash && npx @orivon/sdk@${SDK_VERSION} pack  # CID ${pack.cid}, pkg-hash ${pack.bundleHash}`)
  })

  it('takes the id the contract gave with --interactions-id, and then does not warn', async () => {
    const root = await packed()
    const ran = await run(root, NO_ENV, 'listing', '--interactions-id', '17')
    expect(ran.code).toBe(0)
    expect(ran.out.some((line) => line.startsWith('warning'))).toBe(false)
    expect(draftOf(root)['interactionsId']).toBe(17)
  })

  it('refuses an id that is not a whole number from 1 as a wrong command line, writing nothing', async () => {
    const root = await packed()
    for (const bad of ['0', '-1', '1.5', 'x', '9007199254740993']) {
      expect(await run(root, NO_ENV, 'listing', `--interactions-id=${bad}`)).toEqual({ code: 2, out: [], err: [words.usageError(words.listingInteractionsId(bad))] })
    }
    expect(existsSync(join(root, '.orivon', 'listing.draft.json'))).toBe(false)
  })

  it('asks for pack first when .orivon/pack.json is not there, and says when it cannot be read as one', async () => {
    const root = project(FILES, MANIFEST)
    writeFileSync(join(root, 'orivon.json'), JSON.stringify({ site: 'site', listing: LISTING }))
    await run(root, NO_ENV, 'hash')
    expect(await run(root, NO_ENV, 'listing')).toEqual({ code: 1, out: [`problem .orivon/pack.json: ${words.listingNoPack}`], err: [] })
    await run(root, NO_ENV, 'pack')
    writeFileSync(join(root, '.orivon', 'pack.json'), '{')
    expect((await run(root, NO_ENV, 'listing')).out).toEqual([`problem .orivon/pack.json: ${words.listingPackShape}`])
    writeFileSync(join(root, '.orivon', 'pack.json'), '{"cid": 1}')
    expect((await run(root, NO_ENV, 'listing')).out).toEqual([`problem .orivon/pack.json: ${words.listingPackShape}`])
  })

  it('refuses a pack.json that is not of the folder as it stands now, naming both hashes', async () => {
    const root = await packed()
    const before = (JSON.parse(readFileSync(join(root, '.orivon', 'pack.json'), 'utf8')) as { bundleHash: string }).bundleHash
    writeFileSync(join(root, 'site', 'index.html'), '<title>Changed</title>\n')
    await run(root, NO_ENV, 'hash')
    const ran = await run(root, NO_ENV, 'listing')
    expect(ran.code).toBe(1)
    expect(ran.out).toHaveLength(1)
    expect(ran.out[0]).toMatch(new RegExp(`^problem .orivon/pack\\.json: was written for another state of the site folder \\(pack: ${before}, now: sha256:[0-9a-f]{64}\\)`))
    expect(existsSync(join(root, '.orivon', 'listing.draft.json'))).toBe(false)
  })

  it('keeps the draft but fails, in the Store\'s words, when its reader refuses it: a field the project does not hold', async () => {
    const root = await packed({ title: 'Acme names' })
    const ran = await run(root, NO_ENV, 'listing', '--interactions-id', '1')
    expect(ran.code).toBe(1)
    expect(ran.out.slice(-1)).toEqual([`problem .orivon/listing.draft.json: ${words.listingRefused('missing-key', 'description')}`])
    expect(ran.out.join('\n')).not.toContain(words.listingAccepted)
    expect(existsSync(join(root, '.orivon', 'listing.draft.json'))).toBe(true)
  })

  it('names the reason and the field for a text the Store refuses', async () => {
    const root = await packed({ ...LISTING, title: 'x'.repeat(81) })
    expect((await run(root, NO_ENV, 'listing', '--interactions-id', '1')).out.slice(-1)).toEqual([`problem .orivon/listing.draft.json: ${words.listingRefused('bad-length', 'title')}`])
  })

  it('refuses a picture that is not a file of the site folder, and one that is neither a file nor an address, before it writes anything', async () => {
    const missing = await packed({ ...LISTING, picture: 'art/none.png' })
    expect(await run(missing, NO_ENV, 'listing')).toEqual({ code: 1, out: [`problem site/art/none.png: ${words.listingPictureFile('picture', 'art/none.png')}`], err: [] })
    const odd = await packed({ ...LISTING, picture: 'gopher://x', screenshots: ['../up.png'] })
    expect((await run(odd, NO_ENV, 'listing')).out).toEqual([
      `problem site/gopher://x: ${words.listingPictureUnreadable('picture', 'gopher://x')}`,
      `problem site/../up.png: ${words.listingPictureUnreadable('screenshots[0]', '../up.png')}`
    ])
    expect(existsSync(join(odd, '.orivon', 'listing.draft.json'))).toBe(false)
  })

  it('takes a picture that is a file of the folder, and one that is an address of another protocol, and lets the reader judge the address', async () => {
    const root = await packed({ ...LISTING, picture: 'icon.svg', screenshots: ['https://example.com/a.png'] }, { ...FILES })
    const ran = await run(root, NO_ENV, 'listing', '--interactions-id', '1')
    expect(ran.out.slice(-1)).toEqual([`problem .orivon/listing.draft.json: ${words.listingRefused('no-verifiable-source', 'screenshots[0]')}`])
    expect(draftOf(root)['screenshots']).toEqual([{ https: 'https://example.com/a.png' }])
  })

  it('warns about a file whose name the Store\'s publish page would refuse, and still writes the draft', async () => {
    const root = await packed(LISTING, { ...FILES, 'a b.txt': 'x\n' })
    const ran = await run(root, NO_ENV, 'listing', '--interactions-id', '1')
    expect(ran.code).toBe(0)
    expect(ran.out[0]).toBe(`warning a b.txt: ${words.listingFileName('a b.txt')}`)
    expect(ran.out).toContain(words.listingAccepted)
  })

  it('lists the first refused names and counts the rest', async () => {
    const many: Record<string, string> = { ...FILES }
    for (let at = 0; at < 7; at += 1) many[`bad ${String(at)}.txt`] = 'x\n'
    const root = await packed(LISTING, many)
    const ran = await run(root, NO_ENV, 'listing', '--interactions-id', '1')
    expect(ran.out.filter((line) => line.startsWith('warning'))).toHaveLength(6)
    expect(ran.out[5]).toBe(`warning site: ${words.listingFileNameMore(2)}`)
  })

  it('does not go on when the project file has problems', async () => {
    expect((await run(temporary(), NO_ENV, 'listing')).out).toEqual([`problem orivon.json: ${words.projectNoFile}`])
  })
})
