// What docs/site-publishing.md promises, held to the code it describes: the lines `pack` prints and the file it writes (read
// back as a CAR), the CID it gives the same folder and a changed one, the addresses the project file takes for the visitor
// page, and the way an address written into every page moves the bundle hash. What no test of this repository can hold, the
// path from the CAR file to a visit in Orivon, the page marks provisional, and a test here holds that it says so. The section on a
// service worker of the site's own file says only what was opened and what was not, and a test holds those words and its links.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CarReader } from '@ipld/car'
import { describe, expect, it, vi } from 'vitest'
import { FIRST_NEXT } from '../src/adapters/next-output.ts'
import { INLINE_LIMIT } from '../src/adapters/vite-output.ts'
import { parseProjectText } from '../src/project.ts'
import * as words from '../src/words.ts'
import { ENV, handBuilt, pagesBuilt } from './build-support.ts'
import { anchorsOf, section } from '../../../scripts/docs-site-support.ts'
import { frozenCopy, run } from './bundle-support.ts'

// Packing writes a CAR and builds run a command of their own: on a loaded machine that takes longer than five seconds.
vi.setConfig({ testTimeout: 300_000 })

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

  it('writes .orivon/<id>-<version>.car and .orivon/pack.json with the six keys the page names, for a folder `hash` declared', async () => {
    const root = frozenCopy()
    const ran = await run(root, NO_KUBO, 'pack')
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(existsSync(join(root, '.orivon', 'com.example.frozen-1.0.0.car'))).toBe(true)
    const keys = Object.keys(JSON.parse(readFileSync(join(root, '.orivon', 'pack.json'), 'utf8')) as object)
    expect(keys).toEqual(['cid', 'car', 'bundleHash', 'files', 'bytes', 'sdk'])
    const text = await page()
    expect(text).toContain('`.orivon/<id>-<version>.car`')
    expect(text).toContain('`cid`, `car`, `bundleHash`, `files`, `bytes` and `sdk`')
  })

  it('writes a CAR whose only root is the CID it printed, and the same CAR and CID for the same folder', async () => {
    const root = frozenCopy()
    const first = await run(root, NO_KUBO, 'pack')
    const car = readFileSync(join(root, '.orivon', 'com.example.frozen-1.0.0.car'))
    const reader = await CarReader.fromBytes(car)
    expect((await reader.getRoots()).map((cid) => cid.toString())).toEqual([printed(first.out).cid])
    const second = await run(root, NO_KUBO, 'pack')
    expect(printed(second.out)).toEqual(printed(first.out))
    expect(readFileSync(join(root, '.orivon', 'com.example.frozen-1.0.0.car')).equals(car)).toBe(true)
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
    expect(await read('docs/cli-release.md')).toContain('**`--kubo`:** also asks Kubo for the CID.')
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
    const { settings: config, findings } = parseProjectText(JSON.stringify({ build: { command: 'vite build', output: 'dist' }, gate: { address } }))
    return { accepted: findings.length === 0, config: config?.gate }
  }

  it('takes a .eth name, ipfs://<name> and ipns://<name>, and refuses an https address and anything after the name', () => {
    for (const address of ['mysite.eth', 'ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi', 'ipns://mysite.eth']) expect(given(address), address).toMatchObject({ accepted: true })
    for (const address of ['https://mysite.example', 'mysite.eth/docs', 'ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi/about']) expect(given(address), address).toMatchObject({ accepted: false })
  })

  it('says so in the words the project file is refused with, and names the three forms and the two it refuses', async () => {
    const text = await page()
    expect(words.projectGateAddress('x')).toContain('must be a .eth name, ipfs://<name> or ipns://<name>, with nothing after the name')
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
  it('says that a first visit by the address was made by hand and no test holds it, marks the rest provisional and says what would settle it', async () => {
    const text = await page()
    expect(text).toContain('**Provisional.**')
    expect(text).toContain('the CAR file `pack` wrote was given to a test gateway on one computer, `ipfs://<CID>` was opened in a development build of Orivon (not the commit this SDK is synced to), the install question was answered')
    expect(text).toContain('was made by hand at SDK commit bfd7dc9, no test of this repository holds it, and nothing runs it again when `pack` changes')
    expect(text).not.toContain('a spec of Orivon')
    expect(text).not.toContain('are held by tests, and so is a first visit')
    expect(text.split('\n').find((line) => line.startsWith('**Provisional.**')), 'names no branch, checkout or machine').not.toMatch(/branch|checkout|worktree|feat\/|\/home\/|~\//)
    expect(text).toContain('the bundle hash `build` printed and the CID `pack` printed in what Orivon recorded')
    expect(text).toContain('no test and no measurement has opened that file from a pinning service or a node of your own, or by a name')
    expect(text).not.toContain('no test and no measurement has opened in Orivon the CAR file `pack` wrote')
    expect(text).toContain('What would settle it')
    expect(text).toContain('not described here')
  })

  it('says the same of the proof in the skill page that follows it', async () => {
    const skill = await read('skills/orivon-web3site/publishing.md')
    expect(skill).toContain('opened in a development build of Orivon (not the commit this SDK is synced to) at `ipfs://<CID>` with the install question, each page, and the bundle hash and the CID in what Orivon recorded')
    expect(skill).toContain('was made by hand at SDK commit bfd7dc9, no test of this repository holds it, and nothing runs it again when `pack` changes')
    expect(skill).not.toContain('a spec of Orivon')
    expect(skill).not.toContain('Held by a spec')
    expect(skill).toContain('no test and no measurement has opened that file from a pinning service or a node of your own, or by a name')
  })
})

describe('site-publishing.md, deep links in another browser', () => {
  const PART = '## Deep links in another browser'
  const part = async (): Promise<string> => {
    const text = await page()
    const from = text.indexOf(PART)
    return text.slice(from, text.indexOf('\n## ', from + 1))
  }

  it('is the section the hint of _redirects names, which the pages that link to it name by its anchor', async () => {
    expect((await page()).includes(`\n${PART}\n`)).toBe(true)
    expect(words.reachRedirects).toContain('(section Deep links in another browser of docs/site-publishing.md of the SDK)')
    expect([...(await page()).matchAll(/^#{1,6} (.+)$/gm)].map((match) => (match[1] as string).toLowerCase().replace(/[^a-z0-9 _-]/g, '').replace(/ /g, '-'))).toContain('deep-links-in-another-browser')
    for (const name of ['site-checking', 'site-routing']) expect(await read(`docs/${name}.md`), name).toContain('(site-publishing.md#deep-links-in-another-browser)')
  })

  it('says what was seen with which gateway and what was not, and names the specification of the file where a reader needs it', async () => {
    const text = await part()
    for (const said of [
      'Seen with Kubo 0.43.2, offline, in a headless Chromium, with a Vite and React Router project: at `/about` and `/inbox/42` the gateway answered its own 404 page',
      'with the rule `/* /index.html 200` changed that where the gateway serves the site at a subdomain: it answered the entry at the typed address. Under a path (`/ipfs/<cid>/`) it never did.',
      'The specification of the file (specs.ipfs.tech/http-gateways/web-redirects-file/) says a subdomain gateway or a DNSLink gateway reads it, and that a file the site holds is never rewritten.',
      'What a gateway at a name such as `mysite.eth` does with the file is not known: no documentation read says, and none was run.',
      'the file joins the bundle, so the bundle hash and the CID change',
      'is answered with the entry\'s bytes under the type of the name asked, so a mistyped one fails as a script error and not as a 404',
      'A hash router (`/#/inbox/42`) needs no rule, since what follows the `#` is never sent to a server.',
      '`check` hints at a `_redirects` file, and `build` writes none'
    ]) expect(text, said).toContain(said)
    expect(text).not.toContain('eth.limo')
  })

  it('writes no _redirects of its own, and a file of that name in the output joins the bundle and moves its hash', async () => {
    const entry = '<!doctype html>\n<html>\n<head>\n<title>x</title>\n</head>\n<body>x</body>\n</html>\n'
    const hashOf = async (dist: Record<string, string>): Promise<string> => (await run(handBuilt(dist), ENV, 'build', '--no-run')).out.find((line) => line.startsWith('Bundle ')) ?? 'missing'
    const without = await hashOf({ 'index.html': entry })
    expect(without).toMatch(/^Bundle sha256:/)
    expect(await hashOf({ 'index.html': entry, '_redirects': '/* /index.html 200\n' })).not.toBe(without)
    const root = handBuilt({ 'index.html': entry })
    expect((await run(root, ENV, 'build', '--no-run')).code).toBe(0)
    expect(existsSync(join(root, '.orivon', 'site', '_redirects'))).toBe(false)
  })
})

describe('site-publishing.md, a service worker', () => {
  it('says what a service worker of the site\'s own file did, where it was opened, and what was not', async () => {
    const text = section(await page(), 'A service worker')
    for (const part of [
      "A page that registers a worker written in a file beside it (`navigator.serviceWorker.register('sw.js')`) works as in any browser, for the folder its file is in:",
      'the registration resolves, the worker becomes active and takes the page, a `fetch` of an address in that folder that no file holds is answered by the worker, and a reloaded page is controlled by it from the start.',
      'It was opened in a development build of Orivon on Chrome 152, through `preview` and as an installed site, and in headless Chromium, Firefox and WebKit with and without the policy.',
      "The `worker-src 'self' blob:` of the policy admits a worker from a file of the site.",
      "- A worker asked for a wider scope than its folder (Orivon sends no `Service-Worker-Allowed` header), and what a worker's cache answers after the site is updated to a new version.",
      "- A request to another host: a worker's own `fetch` is not routed through the site's grants, and none was made."
    ]) expect(text, part).toContain(part)
  })

  it('follows the section on an update, links the policy page at headings that exist, and is the page the policy page links for the worker', async () => {
    const text = await page()
    expect(text.indexOf('\n## A service worker\n')).toBeGreaterThan(text.indexOf('\n## An update\n'))
    expect(anchorsOf(text)).toContain('a-service-worker')
    const policy = await read('docs/site-policy.md')
    for (const anchor of ['the-policy', 'what-was-not-measured']) {
      expect(text, anchor).toContain(`(site-policy.md#${anchor})`)
      expect(anchorsOf(policy), anchor).toContain(anchor)
    }
    expect(policy).toContain('(site-publishing.md#a-service-worker)')
    expect(policy, 'the policy page says the row the worker sentence rests on').toContain("| `worker-src` | `'self' blob:` |")
  })
})

describe('site-publishing.md, few files', () => {
  it('names the settings the Vite adapter and withOrivon add, with the limit and the first Next.js the code holds, and the line that names a setting kept', async () => {
    const text = section(await page(), 'Few files')
    for (const part of ['`build.cssCodeSplit`', '`build.assetsInlineLimit`', '`experimental.turbopackChunking`', `a file under ${String(INLINE_LIMIT / 1024)} KiB, but a script,`, `a small image or font under ${String(INLINE_LIMIT / 1024)} KiB`, `**Next.js** ${FIRST_NEXT.join('.')} and later`, 'no `.gz` or `.br` file']) expect(text, part).toContain(part)
    expect(words.adaptersViteKept('build.cssCodeSplit', 'css')).toMatch(/^kept build\.cssCodeSplit /)
    expect(await read('docs/site-frameworks.md')).toContain('(site-publishing.md#few-files)')
    expect(anchorsOf(await page())).toContain('few-files')
  })
})
