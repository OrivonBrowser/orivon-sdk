// What docs/site-publishing.md promises, held to the code it describes: the lines `pack` prints and the file it writes (read
// back as a CAR), the CID it gives the same folder and a changed one, the addresses the project file takes for the visitor
// page, and the way an address written into every page moves the bundle hash. What no test of this repository can hold, the
// path from the CAR file to a visit in Orivon, the page marks provisional, and a test here holds that it says so.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CarReader } from '@ipld/car'
import { describe, expect, it, vi } from 'vitest'
import { parseConfig } from '../src/config.ts'
import * as words from '../src/words.ts'
import { pagesBuilt } from './build-support.ts'
import { frozenCopy, run } from './bundle-support.ts'

// Packing writes a CAR and builds run a command of their own: on a loaded machine that takes longer than five seconds.
vi.setConfig({ testTimeout: 60_000 })

/** The root of this repository, from this file's place. */
const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const read = (path: string): Promise<string> => readFile(join(REPO_ROOT, path), 'utf8')
const page = (): Promise<string> => read('docs/site-publishing.md')
const NO_KUBO = { PATH: '/nonexistent' }

/** The CID and the bundle hash `pack` printed for the folder, from the lines it printed. */
const printed = (out: readonly string[]): { cid: string, hash: string } => ({
  cid: /^CID (\S+)$/m.exec(out.join('\n'))?.[1] ?? 'missing',
  hash: /^pkg-hash (\S+)$/m.exec(out.join('\n'))?.[1] ?? 'missing'
})

describe('site-publishing.md, what pack prints and writes', () => {
  it('shows the four lines pack ends with, as its words write them', async () => {
    const text = await page()
    const lines = [
      words.packCarLine('out/com.acme.shop-1.2.0.car', 14, 17, 243113), words.packCid('<CID>'), words.packPkgHash('sha256:<64 hex>'), words.KEEP_REMINDER
    ]
    for (const line of lines) expect(text, line).toContain(line)
  })

  it('prints the bundle hash last in build and hash, after the word the page names', async () => {
    expect(words.hashLine('sha256:<64 hex>', 22, 243113)).toMatch(/^Bundle sha256:/)
    expect(await page()).toContain('the value `build` and `hash` print last, after `Bundle`')
  })

  it('writes out/<id>-<version>.car and out/pack.json with the six keys the page names, for a folder `hash` declared', async () => {
    const root = frozenCopy()
    const ran = await run(root, NO_KUBO, 'pack')
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(existsSync(join(root, 'out', 'com.example.frozen-1.0.0.car'))).toBe(true)
    const keys = Object.keys(JSON.parse(readFileSync(join(root, 'out', 'pack.json'), 'utf8')) as object)
    expect(keys).toEqual(['cid', 'car', 'bundleHash', 'files', 'bytes', 'sdk'])
    const text = await page()
    expect(text).toContain('`<out>/<id>-<version>.car`')
    expect(text).toContain('`cid`, `car`, `bundleHash`, `files`, `bytes` and `sdk`')
  })

  it('writes a CAR whose only root is the CID it printed, and the same CAR and CID for the same folder', async () => {
    const root = frozenCopy()
    const first = await run(root, NO_KUBO, 'pack')
    const car = readFileSync(join(root, 'out', 'com.example.frozen-1.0.0.car'))
    const reader = await CarReader.fromBytes(car)
    expect((await reader.getRoots()).map((cid) => cid.toString())).toEqual([printed(first.out).cid])
    const second = await run(root, NO_KUBO, 'pack')
    expect(printed(second.out)).toEqual(printed(first.out))
    expect(readFileSync(join(root, 'out', 'com.example.frozen-1.0.0.car')).equals(car)).toBe(true)
    expect(await page()).toContain('the same folder gives the same file and the same CID')
  })

  it('gives a folder with one byte changed another bundle hash and another CID', async () => {
    const root = frozenCopy()
    const before = printed((await run(root, NO_KUBO, 'pack')).out)
    writeFileSync(join(root, 'site', 'app.js'), `${readFileSync(join(root, 'site', 'app.js'), 'utf8')}// changed\n`)
    expect((await run(root, NO_KUBO, 'pack')).code, 'a folder hash has not declared as it stands is refused').toBe(1)
    expect((await run(root, NO_KUBO, 'hash')).code).toBe(0)
    const after = printed((await run(root, NO_KUBO, 'pack')).out)
    expect(after.cid).not.toBe(before.cid)
    expect(after.hash).not.toBe(before.hash)
    expect(await page()).toContain('a changed byte gives another bundle hash and another CID')
  })

  it('names the flags Kubo is asked the CID with, which `pack --kubo` passes it', async () => {
    expect(await read('packages/sdk/src/kubo.ts')).toContain("run(['add', '--only-hash', '-r', '-H', '--cid-version=1', '-Q', folder])")
    expect(await page()).toContain('`ipfs add --only-hash -r -H --cid-version=1`')
    expect(await read('docs/cli.md')).toContain('**`--kubo`:** also asks Kubo for the CID.')
  })

  it('says the Store lists integrations and a site is published as the folder pack writes, as `listing` says it', async () => {
    const said = 'a Web3site is published as the folder orivon-sdk pack writes, at the ipfs:// address of the CID it prints'
    expect(words.listingNoIntegrations).toContain(said)
    expect(await page()).toContain(said)
  })

  it('links the page that has the longer account of staying reachable, and that page has the section', async () => {
    expect(await page()).toContain('[publishing.md](publishing.md#staying-reachable)')
    expect(await read('docs/publishing.md')).toContain('\n## Staying reachable\n')
  })
})

describe('site-publishing.md, the address of the visitor page', () => {
  const given = (address: string): { accepted: boolean, config: unknown } => {
    const { config, findings } = parseConfig(JSON.stringify({ sdk: 1, build: { command: 'vite build', output: 'dist' }, gate: { address } }))
    return { accepted: findings.length === 0, config: config?.gate }
  }

  it('takes a .eth name, ipfs://<name> and ipns://<name>, and refuses an https address and anything after the name', () => {
    for (const address of ['mysite.eth', 'ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi', 'ipns://mysite.eth']) expect(given(address), address).toMatchObject({ accepted: true })
    for (const address of ['https://mysite.example', 'mysite.eth/docs', 'ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi/about']) expect(given(address), address).toMatchObject({ accepted: false })
  })

  it('says so in the words the project file is refused with, and names the three forms and the two it refuses', async () => {
    const text = await page()
    expect(words.configGateAddress('x')).toContain('must be a .eth name, ipfs://<name> or ipns://<name>, with nothing after the name')
    expect(text).toContain('a `.eth` name, `ipfs://<name>` or `ipns://<name>`, with nothing after the name')
    expect(text).toContain('An `https://` address, or a path after the name, makes the project file refused')
  })

  it('moves the bundle hash when the address changes, so the CID of a build cannot be the address written into it', async () => {
    const hashOf = async (address: string): Promise<string> => (await pagesBuilt({ address })).out.find((line) => line.startsWith('Bundle ')) ?? 'missing'
    const one = await hashOf('one.eth')
    const other = await hashOf('other.eth')
    expect(one).toMatch(/^Bundle sha256:/)
    expect(other).not.toBe(one)
    expect(await page()).toContain('the address is written into every page, so it is part of the bundle: change it and `build` makes another bundle, and `check`, `hash` and `pack` ask for a new build')
  })

  it('names the attribute a site with no build writes the address in, which the contract of the visitor page defines', async () => {
    expect(await page()).toContain('`data-address`')
    expect(await read('packages/site/gate/README.md')).toContain('| `data-address` |')
  })
})

describe('site-publishing.md, what it does not claim', () => {
  it('marks the path from the file to a visit provisional and says what would settle it', async () => {
    const text = await page()
    expect(text).toContain('**Provisional.**')
    expect(text).toContain('no test and no measurement has opened in Orivon the CAR file `pack` wrote')
    expect(text).toContain('What would settle it')
    expect(text).toContain('not described here')
  })
})
