// The visitor page `build` places: the seven files `orivon-site` ships under gate/, the two tags and the text written into a page, and what
// the project file may say about the page's address and mount, which is what the page's own script answers and nothing written twice.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { VISITOR_FILES, VISITOR_FOLDER, VISITOR_SCRIPT, escapeAttribute, isVisitorFile, visitorBytes, visitorNoscript, visitorTags } from '../src/bundle/visitor.ts'
import { visitorAcceptsAddress, visitorAcceptsMount } from '../src/bundle/visitor-core.ts'
import { at, loadCore } from '../../site/tests/gate-harness.ts'

const GATE = join(import.meta.dirname, '..', '..', 'site', 'gate')
const SITE_PACKAGE = join(GATE, '..', 'package.json')

describe('the files of the visitor page', () => {
  it('are the files of the package\'s gate folder but its README, and each is read from the installed package', () => {
    expect([...VISITOR_FILES].sort()).toEqual(readdirSync(GATE).filter((name) => name !== 'README.md').sort())
    for (const name of VISITOR_FILES) expect(visitorBytes(name).equals(readFileSync(join(GATE, name))), name).toBe(true)
  })

  it('are the ones the package exports, so a program finds them where the package says they are', () => {
    const { exports } = JSON.parse(readFileSync(SITE_PACKAGE, 'utf8')) as { exports: Record<string, unknown> }
    expect(Object.keys(exports).filter((key) => key.startsWith('./gate/')).sort()).toEqual(VISITOR_FILES.map((name) => `./gate/${name}`).sort())
  })

  it('are at orivon-gate/, a name with no leading dot, which some hosts serve no folder of', () => {
    expect(VISITOR_FOLDER).toBe('orivon-gate')
    expect(VISITOR_SCRIPT).toBe('orivon-gate/gate.js')
    expect(isVisitorFile('orivon-gate/core.js')).toBe(true)
    expect(isVisitorFile('orivon-gate/noscript.html')).toBe(true)
    expect(isVisitorFile('orivon-gate/README.md')).toBe(false)
    expect(isVisitorFile('docs/orivon-gate/core.js')).toBe(false)
    expect(isVisitorFile('core.js')).toBe(false)
  })
})

describe('the two tags', () => {
  const first = (src: string): string => `<script src="${src}orivon-gate/core.js"></script>`
  const second = (src: string, attributes = ''): string => `<script src="${src}orivon-gate/gate.js"${attributes}></script>`

  it('are two synchronous classic scripts, the first script of the pair and then the second, with no attribute for what is the default', () => {
    expect(visitorTags('', { mode: 'page' })).toBe(`${first('')}${second('')}`)
  })

  it('go up to the site\'s root by one ../ for each folder the page\'s addresses resolve against', () => {
    expect(visitorTags('docs/', { mode: 'page' })).toBe(`${first('../')}${second('../')}`)
    expect(visitorTags('docs/guide/', { mode: 'page' })).toBe(`${first('../../')}${second('../../')}`)
  })

  it('carry the mode, the address and the mount as the data attributes the second script reads, each only when there is a value', () => {
    expect(visitorTags('', { mode: 'card' })).toBe(`${first('')}${second('', ' data-mode="card"')}`)
    expect(visitorTags('', { mode: 'page', address: 'mysite.eth' })).toBe(`${first('')}${second('', ' data-address="mysite.eth"')}`)
    expect(visitorTags('a/', { mode: 'card', address: 'ipfs://bafy', mount: '/repo' })).toBe(`${first('../')}${second('../', ' data-mode="card" data-address="ipfs://bafy" data-mount="/repo"')}`)
  })

  it('write a value as an attribute in double quotes holds it: & and the quote and the angle brackets as references', () => {
    expect(escapeAttribute('a"b&c<d>e')).toBe('a&quot;b&amp;c&lt;d&gt;e')
    expect(escapeAttribute('plain.eth')).toBe('plain.eth')
    expect(escapeAttribute('&amp;')).toBe('&amp;amp;')
    expect(visitorTags('', { mode: 'page', address: 'a"b&c', mount: '/x"y' })).toContain(' data-address="a&quot;b&amp;c" data-mount="/x&quot;y"')
  })
})

describe('the text for a visitor with no JavaScript', () => {
  it('is the package\'s noscript.html, as it is', () => {
    expect(visitorNoscript()).toBe(readFileSync(join(GATE, 'noscript.html'), 'utf8'))
  })
})

describe('what the project file may say of the address and the mount', () => {
  const core = loadCore()
  const ordinary = at('https://example.com/')
  const ADDRESSES = [
    'mysite.eth', 'My-Site.ETH', 'sub.mysite.eth', 'mysite.eth/', ' mysite.eth ', 'ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi', 'ipns://example.com', 'ipns://k51qzi5uqu5dm0v7',
    '', 'mysite', 'mysite.com', 'mysite.eth/path', 'mysite.eth?x=1', 'mysite.eth#top', 'https://mysite.eth', 'ipfs://', 'ipfs://a/b', 'ipfs://a b', 'bzz://abc', 'a"b.eth', 'a&b.eth', '<a>.eth', 'a\\b.eth', 'a b.eth', '-a.eth', '.eth', 'a..eth', 'ipfs://a&b', 'ipfs://a"b'
  ]
  const MOUNTS = ['/repo', '/a/b', '/repo/', '/repo//', '/', '', 'repo', '/re?po', '/re#po', '/a b', '/%2e', '\\repo', '//x']

  it.each(ADDRESSES)('says of the address %j what the page\'s own script says', (address) => {
    expect(visitorAcceptsAddress(address)).toBe(core.targetOf(ordinary, { address }) !== undefined)
  })

  it.each(MOUNTS)('says of the mount %j what the page\'s own script says', (mount) => {
    expect(visitorAcceptsMount(mount)).toBe(core.mountOf(ordinary, { mount }) !== '')
  })

  it('takes the addresses the contract names and refuses the ones it does not, so the corpus above is not all of one kind', () => {
    const taken = ADDRESSES.filter(visitorAcceptsAddress)
    expect(taken).toContain('mysite.eth')
    expect(taken).toContain('ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi')
    expect(taken).not.toContain('mysite.com')
    expect(taken).not.toContain('a"b.eth')
    expect(taken).not.toContain('a&b.eth')
    expect(MOUNTS.filter(visitorAcceptsMount)).toEqual(['/repo', '/a/b', '/repo/', '/repo//', '/a b', '/%2e', '//x'])
  })
})
