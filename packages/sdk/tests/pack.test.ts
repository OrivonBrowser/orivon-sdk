import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CarReader } from '@ipld/car'
import { describe, expect, it, vi } from 'vitest'
import { packFolder } from '../src/car.ts'
import { SDK_VERSION } from '../src/version.ts'
import * as words from '../src/words.ts'
import { BASE_MANIFEST, MANIFEST, nestedFiles } from './bundle-fixtures.ts'
import { frozenCopy, project, run, temporary } from './bundle-support.ts'
import type { Ran } from './bundle-support.ts'

// Packing writes a CAR and may start Kubo twice: on a loaded machine that takes longer than the default five seconds.
vi.setConfig({ testTimeout: 300_000 })

const NO_KUBO = { PATH: '/nonexistent' }
const KUBO = spawnSync('ipfs', ['version'], { env: process.env }).status === 0

// THE FROZEN CIDS. Each was computed with Kubo 0.43.1, `ipfs add --only-hash -r -H --cid-version=1 -Q <site>`, on the folder
// as `hash` leaves it, and `pack` printed the same CID before it was committed here:
// - frozen: the committed three-file site (fixtures/frozen/site, the bundle hash of hash.test.ts);
// - nested: nestedFiles() under BASE_MANIFEST: folders three deep, a 300 KiB file that takes two chunks, an empty file;
// - sharded: 3000 files with 60-letter names in one folder, past the 256 KiB of links a directory holds before it becomes a HAMT.
// A CID that moves means this package no longer builds the folder the Store's importer and the browser's node build.
const FROZEN = { cid: 'bafybeigwvradufas2vzjp4dt7boc5sgitl2k767ycnmdwfern6p4qim7ym', hash: 'sha256:cf6626b64968a6318587fa8e1cb48b70c26dacf1a17ed14e7a7d36082773e501', files: 4 }
const NESTED = { cid: 'bafybeibqiuzhnaazuhasaieg7zj6gu6r7oozjkvaimeqt2afcsgoyiktty', hash: 'sha256:568cbc1634adf12e9bd7f7f7a64a7d17ee2241496c87e9649c1258186a4f8757', files: 7 }
const SHARDED = { cid: 'bafybeidiwtcx3ohilcepuhyygucmcr3rzu5kzxvt4hnhbjh256pglk2ejy', hash: 'sha256:b9cd297ba367668caf1cb7c290eb7372a6845507644ed61699eb55a30309a4a0', files: 3003 }

async function packed (root: string, ...flags: string[]): Promise<Ran> {
  const hashed = await run(root, NO_KUBO, 'hash')
  expect(hashed.code, hashed.out.join('\n')).toBe(0)
  return run(root, NO_KUBO, 'pack', ...flags)
}

const summaryOf = (root: string): Record<string, unknown> => JSON.parse(readFileSync(join(root, '.orivon', 'pack.json'), 'utf8')) as Record<string, unknown>

describe('pack and the CIDs Kubo computes', () => {
  it('gives the frozen site the CID Kubo gave it, and prints the lines a publisher needs', async () => {
    const root = frozenCopy()
    const ran = await run(root, NO_KUBO, 'pack')
    expect(ran.err).toEqual([])
    expect(ran.code).toBe(0)
    expect(ran.out.slice(1)).toEqual([words.packCid(FROZEN.cid), words.packPkgHash(FROZEN.hash), words.KEEP_REMINDER])
    expect(ran.out[0]).toMatch(/^car \.orivon\/com\.example\.frozen-1\.0\.0\.car · 4 files · 6 blocks · \d+ bytes$/)
    expect(words.KEEP_REMINDER).toBe('Keep this bundle pinned where it stays reachable: the Store hides a listing whose files it cannot fetch.')
  })

  it('writes .orivon/pack.json with the CID, the CAR, the bundle hash, the files, their bytes and the SDK', async () => {
    const root = frozenCopy()
    await run(root, NO_KUBO, 'pack')
    const site = join(root, 'site')
    const sizes = ['.well-known/orivon.json', '.well-known/orivon-ddoc.json', 'index.html', 'app.js'].map((path) => readFileSync(join(site, path)).length)
    expect(summaryOf(root)).toEqual({
      cid: FROZEN.cid,
      car: '.orivon/com.example.frozen-1.0.0.car',
      bundleHash: FROZEN.hash,
      files: FROZEN.files,
      bytes: sizes.reduce((total, size) => total + size, 0),
      sdk: SDK_VERSION
    })
  })

  it('gives a nested folder with a file of two chunks and an empty file the CID Kubo gave it', async () => {
    const root = project(nestedFiles())
    const ran = await packed(root)
    expect(ran.out.slice(1, 3)).toEqual([words.packCid(NESTED.cid), words.packPkgHash(NESTED.hash)])
    expect(summaryOf(root)).toMatchObject({ cid: NESTED.cid, bundleHash: NESTED.hash, files: NESTED.files, car: '.orivon/com.example.nested-2.1.0.car' })
  })

  // 3,000 files, each written, read and checked: about a minute on Windows, which opens and looks up a file far more slowly.
  it('gives a folder too large for one directory block the CID Kubo gave it', async () => {
    const many: Record<string, string> = { 'index.html': '<title>x</title>\n' }
    for (let at = 0; at < 3000; at += 1) many[`files/${'n'.repeat(60)}-${String(at).padStart(5, '0')}.txt`] = `file ${String(at)}\n`
    const root = project(many)
    const ran = await packed(root)
    expect(ran.out.slice(1, 3)).toEqual([words.packCid(SHARDED.cid), words.packPkgHash(SHARDED.hash)])
    expect(summaryOf(root)).toMatchObject({ files: SHARDED.files })
  }, 180_000)

  it('writes the same CAR bytes on every run, a CAR whose only root is the CID and whose every block hashes to its CID', async () => {
    const root = project(nestedFiles())
    await packed(root)
    const car = join(root, '.orivon', 'com.example.nested-2.1.0.car')
    const first = readFileSync(car)
    await run(root, NO_KUBO, 'pack')
    expect(readFileSync(car).equals(first)).toBe(true)
    const reader = await CarReader.fromBytes(first)
    expect((await reader.getRoots()).map((root) => root.toString())).toEqual([NESTED.cid])
    let blocks = 0
    for await (const block of reader.blocks()) {
      blocks += 1
      expect(Buffer.from(block.cid.multihash.digest).toString('hex')).toBe(createHash('sha256').update(block.bytes).digest('hex'))
    }
    expect(blocks).toBe(15)
    expect(await reader.has((await reader.getRoots())[0] as never)).toBe(true)
  })
})

describe('packFolder', () => {
  const CHUNK = 262_144

  it('writes a chunk that stands in two files once, a file of whole chunks and an empty file, each block hashing to its CID', async () => {
    const dir = temporary()
    const twice = Buffer.concat([Buffer.alloc(CHUNK, 1), Buffer.alloc(CHUNK, 2)])
    const files = { 'a.bin': twice, 'b.bin': Buffer.concat([twice, Buffer.from('end')]), 'empty.txt': Buffer.alloc(0) }
    for (const [name, bytes] of Object.entries(files)) writeFileSync(join(dir, name), bytes)
    const parts: Uint8Array[] = []
    const made = await packFolder(Object.keys(files).map((relative) => ({ relative, absolute: join(dir, relative) })))
    const written = await made.writeCar((part) => { parts.push(part) })
    const car = Buffer.concat(parts)
    expect(written.bytes).toBe(car.length)
    const reader = await CarReader.fromBytes(car)
    const keys: string[] = []
    for await (const block of reader.blocks()) {
      expect(Buffer.from(block.cid.multihash.digest).toString('hex')).toBe(createHash('sha256').update(block.bytes).digest('hex'))
      keys.push(block.cid.toString())
    }
    // The CID is Kubo 0.43.1's own, by the command above. The folder, the two files' nodes, the two chunks they share, the end of the second and the empty file.
    expect(keys.length).toBe(7)
    expect(new Set(keys).size).toBe(7)
    expect(written.blocks).toBe(7)
    expect(made.cid).toBe('bafybeifs2csiqtn5fvodsjgu2eprtglwxwppnfow3ksw27dkvftarcmnca')
  })

  it('stops, naming the file, when one changes between the tree and the CAR', async () => {
    const dir = temporary()
    writeFileSync(join(dir, 'a.txt'), 'first')
    const made = await packFolder([{ relative: 'a.txt', absolute: join(dir, 'a.txt') }])
    writeFileSync(join(dir, 'a.txt'), 'other')
    await expect(made.writeCar(() => {})).rejects.toThrow(words.packChanged('a.txt'))
  })
})

describe('pack refuses before it packs', () => {
  it('tells you to run hash when the folder is not declared as it stands, and writes nothing', async () => {
    const root = project({ 'index.html': 'x', 'a.js': 'y' })
    const ran = await run(root, NO_KUBO, 'pack')
    expect(ran.code).toBe(1)
    expect(ran.out).toEqual([`problem ${MANIFEST}: ${words.assetsStale}`, `problem .well-known/orivon-ddoc.json: ${words.ddocMissing}`, `problem ${MANIFEST}: ${words.packNeedsHash}`])
    expect(existsSync(join(root, '.orivon'))).toBe(false)
  })

  it('refuses a folder changed after hash ran, naming the stale ddoc', async () => {
    const root = frozenCopy()
    writeFileSync(join(root, 'site', 'app.js'), 'console.log("changed")\n')
    const ran = await run(root, NO_KUBO, 'pack')
    expect(ran.out).toEqual([`problem .well-known/orivon-ddoc.json: ${words.ddocStale}`, `problem ${MANIFEST}: ${words.packNeedsHash}`])
    expect(existsSync(join(root, '.orivon'))).toBe(false)
  })

  it('refuses an id or a version that cannot name a file, and says which is missing', async () => {
    const odd = project({ 'index.html': 'x' }, { ...BASE_MANIFEST, id: 'a/b' })
    expect((await packed(odd)).out).toEqual([`problem ${MANIFEST}: ${words.packName('a/b', '2.1.0')}`])
    const bare = project({ 'index.html': 'x' }, { entry: 'index.html' })
    expect((await packed(bare)).out).toEqual([`problem ${MANIFEST}: ${words.required('id')}`, `problem ${MANIFEST}: ${words.required('version')}`])
  })

  it('does not go on when the project file or the manifest has problems', async () => {
    expect((await run(temporary(), NO_KUBO, 'pack')).out).toEqual([`problem orivon.json: ${words.projectNoFile}`])
  })
})

/** A folder holding an `ipfs` that answers like the script says, to put first on a PATH. */
function fakeIpfs (add: string): NodeJS.ProcessEnv {
  const bin = join(temporary(), 'bin')
  mkdirSync(bin)
  writeFileSync(join(bin, 'ipfs'), `#!/bin/sh\ncase "$1" in\n  init) exit 0 ;;\n  add) ${add} ;;\nesac\n`)
  chmodSync(join(bin, 'ipfs'), 0o755)
  return { PATH: bin }
}

describe('pack --kubo', () => {
  it('warns, and still packs, when ipfs is not on the PATH', async () => {
    const root = frozenCopy()
    const ran = await run(root, NO_KUBO, 'pack', '--kubo')
    expect(ran.code).toBe(0)
    expect(ran.out).toContain(`warning ${MANIFEST}: ${words.kuboMissing}`)
    expect(existsSync(join(root, '.orivon', 'pack.json'))).toBe(true)
  })

  it.skipIf(!KUBO)('agrees with the real Kubo on the frozen site and on a nested one, whatever dot-files lie beside the files', async () => {
    for (const [root, cid] of [[frozenCopy(), FROZEN.cid], [project({ ...nestedFiles(), '.DS_Store': 'x', '.git/HEAD': 'ref' }), NESTED.cid]] as const) {
      await run(root, process.env, 'hash')
      const ran = await run(root, process.env, 'pack', '--kubo')
      expect(ran.err).toEqual([])
      expect(ran.code).toBe(0)
      expect(ran.out).toContain(words.kuboAgrees(cid))
    }
  })

  it.skipIf(process.platform === 'win32')('treats a different CID as a problem and writes no CAR', async () => {
    const root = frozenCopy()
    const other = 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi'
    const ran = await run(root, fakeIpfs(`echo ${other}`), 'pack', '--kubo')
    expect(ran.code).toBe(1)
    expect(ran.out).toEqual([`problem ${MANIFEST}: ${words.kuboDiffers(other, FROZEN.cid)}`])
    expect(existsSync(join(root, '.orivon'))).toBe(false)
  })

  it.skipIf(process.platform === 'win32')('treats an ipfs that fails, or prints no CID, as a problem naming why', async () => {
    const failing = await run(frozenCopy(), fakeIpfs('echo "no repo" >&2; exit 3'), 'pack', '--kubo')
    expect(failing).toEqual({ code: 1, out: [`problem ${MANIFEST}: ${words.kuboFailed('no repo')}`], err: [] })
    const garbled = await run(frozenCopy(), fakeIpfs('echo not-a-cid'), 'pack', '--kubo')
    expect(garbled.out).toEqual([`problem ${MANIFEST}: ${words.kuboFailed(words.kuboNoCid('not-a-cid'))}`])
  })

  it.skipIf(process.platform === 'win32')('says why an ipfs that cannot be started did not hash the folder', async () => {
    const env = fakeIpfs('exit 0')
    chmodSync(join(String(env['PATH']), 'ipfs'), 0o644)
    const ran = await run(frozenCopy(), env, 'pack', '--kubo')
    expect(ran.code).toBe(1)
    expect(ran.out).toEqual([expect.stringMatching(/--kubo: ipfs could not hash the site folder: it could not be started \(.*EACCES/)])
  })

  it.skipIf(process.platform === 'win32')('hands Kubo a folder of the packed files alone: no dot-file, no build folder beside them', async () => {
    const root = project({ ...nestedFiles(), '.DS_Store': 'x', '.git/HEAD': 'ref' })
    expect((await run(root, NO_KUBO, 'hash')).code).toBe(0)
    const listing = join(temporary(), 'listing.txt')
    const env = { ...fakeIpfs(`for last in "$@"; do :; done; (cd "$last" && /usr/bin/find . -type f | /usr/bin/sort) > ${listing}; echo ${NESTED.cid}`) }
    expect((await run(root, env, 'pack', '--kubo')).out).toContain(words.kuboAgrees(NESTED.cid))
    expect(readFileSync(listing, 'utf8').trim().split('\n')).toEqual(['./.well-known/orivon-ddoc.json', './.well-known/orivon.json', './css/site.css', './data/empty.txt', './index.html', './js/app.js', './js/vendor/big.bin'])
  })

  it('is an option of pack and of no other command', async () => {
    expect((await run(frozenCopy(), NO_KUBO, 'hash', '--kubo')).code).toBe(2)
  })
})
