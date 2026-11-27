import { describe, expect, it } from 'vitest'
import { CID, KEY, at, escaped, sharedCore } from './gate-harness.ts'
import type { Config } from './gate-harness.ts'

const core = sharedCore()
const none = undefined

describe('the address the visitor is on, when it maps', () => {
  it.each([
    ['an eth.limo name', 'https://vitalik.eth.limo/', 'vitalik.eth'],
    ['an eth.limo page with path, query and fragment', 'https://vitalik.eth.limo/blog/post?x=1&y=2#top', 'vitalik.eth/blog/post?x=1&y=2#top'],
    ['an eth.link name', 'https://vitalik.eth.link/a', 'vitalik.eth/a'],
    ['a name with a subdomain', 'https://blog.vitalik.eth.limo/', 'blog.vitalik.eth'],
    ['a www label, which is part of the name', 'https://www.vitalik.eth.limo/', 'www.vitalik.eth'],
    ['an internationalised label, which stays as the gateway spells it', 'https://xn--n3h.eth.limo/', 'xn--n3h.eth'],
    ['a host written with a trailing dot', 'https://vitalik.eth.limo./x', 'vitalik.eth/x'],
    ['an eth.limo hash route', 'https://vitalik.eth.limo/#/page/2', 'vitalik.eth/#/page/2'],
    ['an eth.limo page whose path looks like a path gateway', `https://vitalik.eth.limo/ipfs/${CID}/x`, `vitalik.eth/ipfs/${CID}/x`],
    ['a name served on its own host', 'https://vitalik.eth/a?x=1', 'vitalik.eth/a?x=1'],
    ['an ipfs subdomain gateway', `https://${CID}.ipfs.dweb.link/`, `ipfs://${CID}`],
    ['an ipfs subdomain gateway page', `https://${CID}.ipfs.dweb.link/a/b?x=1#h`, `ipfs://${CID}/a/b?x=1#h`],
    ['a gateway on localhost', `http://${CID}.ipfs.localhost:8080/docs/`, `ipfs://${CID}/docs/`],
    ['an ipns subdomain gateway', `https://${KEY}.ipns.dweb.link/x`, `ipns://${KEY}/x`],
    ['an ipns subdomain gateway holding a domain, as the gateway spells one name in a label', 'https://docs-ipfs-tech.ipns.dweb.link/', 'ipns://docs.ipfs.tech'],
    ['an ipns label that doubles the hyphen of a domain', 'https://my--site-example-com.ipns.dweb.link/a', 'ipns://my-site.example.com/a'],
    ['an ipfs path gateway', `https://ipfs.io/ipfs/${CID}/`, `ipfs://${CID}`],
    ['an ipfs path gateway without the closing slash', `https://ipfs.io/ipfs/${CID}`, `ipfs://${CID}`],
    ['an ipfs path gateway page', `https://ipfs.io/ipfs/${CID}/docs/index.html?x=1#top`, `ipfs://${CID}/docs/index.html?x=1#top`],
    ['an ipfs path gateway page keeps what is already escaped', `https://ipfs.io/ipfs/${CID}/a%20b/`, `ipfs://${CID}/a%20b/`],
    ['an ipns path gateway on a local node', `http://127.0.0.1:8080/ipns/${KEY}/x`, `ipns://${KEY}/x`],
    ['an ipns path gateway holding a domain', 'https://gateway.example/ipns/docs.ipfs.tech/a', 'ipns://docs.ipfs.tech/a'],
    ['a path gateway whose host looks like a subdomain gateway but has no hash label', `https://gateway.ipfs.io/ipfs/${CID}/about`, `ipfs://${CID}/about`],
    ['an ipns path gateway whose host looks like a subdomain gateway', `https://dweb.ipns.example/ipns/${KEY}/x?y=1#z`, `ipns://${KEY}/x?y=1#z`],
    ['an ipns path gateway holding a .eth name, which Orivon reads by its own verified path', 'https://ipfs.io/ipns/name.eth/about?x=1#top', 'name.eth/about?x=1#top'],
    ['an ipns path gateway holding a .eth name and nothing after it', 'https://ipfs.io/ipns/name.eth/', 'name.eth'],
    ['an ipns path gateway holding a .eth name in capitals', 'https://ipfs.io/ipns/Name.ETH/x', 'name.eth/x'],
    ['an ipns path gateway on a host that looks like a subdomain gateway, holding a .eth name', 'https://gateway.ipfs.io/ipns/name.eth/x', 'name.eth/x'],
    ['an ipns subdomain gateway holding a .eth name, as the gateway spells one name in a label', 'https://name-eth.ipns.dweb.link/a', 'name.eth/a'],
    ['an ipns subdomain gateway holding a .eth name whose hyphen is doubled', 'https://my--site-eth.ipns.dweb.link/', 'my-site.eth'],
    ['an ipns domain that only contains eth, which stays an ipns address', 'https://ipfs.io/ipns/name.etherscan.io/x', 'ipns://name.etherscan.io/x'],
    ['an ipns subdomain gateway holding a .eth name with a subdomain', 'https://blog-name-eth.ipns.localhost:8080/p', 'blog.name.eth/p']
  ])('%s', (_name, address, target) => {
    expect(core.targetOf(at(address), {})).toBe(target)
  })

  it.each([
    ['a site on an ordinary host', 'https://example.com/'],
    ['the gateway domain alone', 'https://eth.limo/'],
    ['a host that only ends like a gateway', 'https://vitalik.eth.limo.evil.example/'],
    ['a gateway name inside a path', 'https://evil.example/vitalik.eth.limo/'],
    ['a name with a character the browser refuses', 'https://a_b.eth.limo/'],
    ['a label that is no name for the browser', 'https://-a.eth.limo/'],
    ['a website of the IPFS project, which only looks like a subdomain gateway', 'https://docs.ipfs.tech/'],
    ['a short label before ipfs', 'https://www.ipfs.io/'],
    ['a short name on a path gateway', 'https://ipfs.io/ipfs/short/'],
    ['a short key on an ipns path gateway', 'https://ipfs.io/ipns/short/'],
    ['an ipfs name that is a domain', 'https://ipfs.io/ipfs/docs.ipfs.tech/'],
    ['a path that only starts like a gateway', `https://example.com/ipfsx/${CID}/`],
    ['a gateway path with no name', 'https://example.com/ipfs/'],
    ['a name that is escaped', `https://example.com/ipfs/${CID}%2f/`],
    ['an ipfs label with a hyphen, which is no hash', 'https://my-site.ipfs.dweb.link/'],
    ['a gateway with no domain after it', `https://${CID}.ipfs/`],
    ['a short name on a path gateway whose host looks like a subdomain gateway', 'https://gateway.ipfs.io/ipfs/short/'],
    ['a subdomain gateway host with no hash label and a path that is no gateway path', 'https://gateway.ipfs.io/about'],
    ['an ipns .eth name the browser would refuse, on a path gateway', 'https://ipfs.io/ipns/-a.eth/'],
    ['an ipns .eth name the browser would refuse, in a subdomain label', 'https://-a-eth.ipns.dweb.link/'],
    ['an ipns name that holds no .eth name', 'https://ipfs.io/ipns/name-eth/x']
  ])('does not map %s', (_name, address) => {
    expect(core.targetOf(at(address), {})).toBe(none)
  })

  it('reads the parts of any location, whatever else the object holds, and refuses one without them', () => {
    expect(core.targetOf({ hostname: 'vitalik.eth.limo', pathname: '/a', search: '', hash: '', href: 'x', host: 'y' } as never, {})).toBe('vitalik.eth/a')
    expect(core.targetOf({} as never, {})).toBe(none)
    expect(core.targetOf({ hostname: 'vitalik.eth.limo' } as never, {})).toBe('vitalik.eth')
  })
})

describe('an escape of a plain character in the name a path gateway holds', () => {
  const ipfs = (name: string, rest = '/'): string => `https://ipfs.io/ipfs/${name}${rest}`
  const ipns = (name: string, rest = '/'): string => `https://ipfs.io/ipns/${name}${rest}`

  it.each([
    ['a letter of an ipfs CID', ipfs(escaped(CID, [3])), `ipfs://${CID}`],
    ['a letter of an ipfs CID, with the escape in capitals', ipfs(escaped(CID, [3, 10], true)), `ipfs://${CID}`],
    ['a digit of an ipfs CID', ipfs(escaped(CID, [CID.indexOf('5')])), `ipfs://${CID}`],
    ['every character of an ipfs CID', ipfs(escaped(CID, [...CID].map((_char, index) => index))), `ipfs://${CID}`],
    ['an ipfs CID with a path, a query and a fragment', ipfs(escaped(CID, [3]), '/docs/a%61b/index.html?x=1#top'), `ipfs://${CID}/docs/a%61b/index.html?x=1#top`],
    ['an ipfs CID with no closing slash', ipfs(escaped(CID, [3]), ''), `ipfs://${CID}`],
    ['a letter of an ipns key', ipns(escaped(KEY, [4]), '/x?y=1'), `ipns://${KEY}/x?y=1`],
    ['a dot of an ipns domain', ipns('docs%2eipfs%2Etech', '/a'), 'ipns://docs.ipfs.tech/a'],
    ['a hyphen, an underscore and a tilde of an ipns domain', ipns('my%2Dsite%2eexample%7e.com', '/'), 'ipns://my-site.example~.com'],
    ['a dot of an ipns .eth name, which Orivon reads by its own verified path', ipns('name%2eeth', '/x'), 'name.eth/x']
  ])('is read as the character: %s', (_name, address, target) => {
    expect(core.targetOf(at(address), {})).toBe(target)
  })

  it('reads the declared address the same way, so the address the visitor is on still wins', () => {
    expect(core.targetOf(at(ipfs(escaped(CID, [3]), '/a')), { address: 'legit.eth' })).toBe(`ipfs://${CID}/a`)
    expect(core.targetOf(at(ipfs(CID, '/a')), { address: 'legit.eth' })).toBe(`ipfs://${CID}/a`)
  })

  it('has one mount for the escaped name and the plain one, which is the key the choice is remembered under', () => {
    for (const [escapedAddress, plainAddress] of [
      [ipfs(escaped(CID, [3]), '/a'), ipfs(CID, '/a')],
      [ipfs(escaped(CID, [3, 20, 40], true), ''), ipfs(CID, '/')],
      [ipns(escaped(KEY, [4]), '/x'), ipns(KEY, '/x')],
      [ipns('docs%2eipfs%2etech', '/'), ipns('docs.ipfs.tech', '/')]
    ] as const) {
      expect(core.mountOf(at(escapedAddress), {}), escapedAddress).toBe(core.mountOf(at(plainAddress), {}))
    }
    expect(core.mountOf(at(ipfs(escaped(CID, [3]), '/a')), {})).toBe(`/ipfs/${CID}`)
    expect(core.mountOf(at(ipns(escaped(KEY, [4]), '/x')), {})).toBe(`/ipns/${KEY}`)
  })

  it('keeps two sites of one gateway apart, whichever way each is written', () => {
    const other = 'bafybeiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    expect(core.mountOf(at(ipfs(escaped(CID, [3]))), {})).not.toBe(core.mountOf(at(ipfs(escaped(other, [3]))), {}))
    expect(core.mountOf(at(ipfs(escaped(CID, [3]))), {})).not.toBe(core.mountOf(at(ipfs(other)), {}))
  })

  it('decodes nothing else: a separator, a dot of the path, an escape of an escape and a letter outside the alphabet are left as they are', () => {
    for (const address of [
      ipfs(`${CID}%2f`), ipfs(`${CID.slice(0, 5)}%2F${CID.slice(5)}`), ipfs(`${CID.slice(0, 5)}%5c${CID.slice(5)}`), ipfs(`${CID.slice(0, 5)}%25${CID.slice(5)}`),
      ipfs(`${CID.slice(0, 3)}%2561${CID.slice(5)}`), ipfs(`${CID.slice(0, 3)}%00${CID.slice(5)}`), ipfs(`${CID.slice(0, 3)}%C3%A9${CID.slice(5)}`), ipfs(`${CID.slice(0, 3)}%${CID.slice(5)}`),
      ipfs(`${CID.slice(0, 3)}%2${CID.slice(5)}`), ipfs(`${CID.slice(0, 3)}%2%361${CID.slice(5)}`), ipfs('%2e%2e'), ipfs('%2e'), ipns('%2e%2e'), ipns('a%2e%2e', '/x'), ipns('docs%2eipfs%2e', '/'),
      ipns('docs%2f.ipfs.tech'), 'https://ipfs.io/%69pfs/' + CID + '/', `https://ipfs.io/ipfs%2f${CID}/`, `https://ipfs.io/ipfs/%2f${CID}/`
    ]) {
      expect(core.targetOf(at(address), {}), address).toBe(none)
      expect(core.mountOf(at(address), {}), address).toBe('')
    }
  })

  it('leaves the path after the name as the address spells it', () => {
    expect(core.targetOf(at(ipfs(CID, '/a%61b/%7e/c%2fd?x=%61#%62')), {})).toBe(`ipfs://${CID}/a%61b/%7e/c%2fd?x=%61#%62`)
  })

  it('gives a link the browser takes, to the very target the plain address gives', () => {
    const plainLink = core.linkFor(core.targetOf(at(ipfs(CID, '/a?x=1#y')), {}) as string)
    expect(core.linkFor(core.targetOf(at(ipfs(escaped(CID, [3]), '/a?x=1#y')), {}) as string)).toBe(plainLink)
    expect(core.nameOf(core.targetOf(at(ipfs(escaped(CID, [3]), '/a')), {}) as string)).toBe(`ipfs://${CID}`)
  })
})

describe('the address the site declares, when the visitor is somewhere else', () => {
  const on = (address: string, config: Partial<Config>): string | undefined => core.targetOf(at(address), config)

  it.each([
    ['a .eth name', 'site.eth', 'site.eth'],
    ['a .eth name in capitals', 'Site.ETH', 'site.eth'],
    ['a name with the slash a person adds', 'site.eth/', 'site.eth'],
    ['a name with spaces around it', '  site.eth  ', 'site.eth'],
    ['an ipfs address', `ipfs://${CID}`, `ipfs://${CID}`],
    ['an ipns address', `ipns://${KEY}`, `ipns://${KEY}`],
    ['an ipns address written with a capital scheme', `IPNS://${KEY}`, `ipns://${KEY}`],
    ['a subdomain of a name', 'blog.site.eth', 'blog.site.eth']
  ])('uses %s, carrying the visitor\'s path, query and fragment', (_name, address, base) => {
    expect(on('https://example.com/about/team?x=1#y', { address })).toBe(`${base}/about/team?x=1#y`)
    expect(on('https://example.com/', { address })).toBe(base)
  })

  it.each([
    ['an https address', 'https://site.eth'],
    ['an ordinary domain', 'site.com'],
    ['a name that is not a .eth name', 'site.org'],
    ['an address that carries a path', `ipfs://${CID}/sub`],
    ['an address that carries a query', 'site.eth?x=1'],
    ['a scheme the gate does not link', 'bzz://site.eth'],
    ['an empty address', ''],
    ['a name with a character the browser refuses', 'a_b.eth'],
    ['a name that is only the suffix', '.eth']
  ])('declines %s, and so does without a target', (_name, address) => {
    expect(on('https://example.com/about', { address })).toBe(none)
  })

  it('has no target when it declares nothing and the visitor is somewhere else', () => {
    expect(on('https://example.com/about', {})).toBe(none)
    expect(on('https://example.com/about', { address: undefined } as never)).toBe(none)
  })

  it('leaves out the mount a site is served under, which is not part of the address it has in Orivon', () => {
    const config = { address: 'site.eth', mount: '/repo' }
    expect(on('https://user.github.io/repo/page?x=1#y', config)).toBe('site.eth/page?x=1#y')
    expect(on('https://user.github.io/repo/', config)).toBe('site.eth')
    expect(on('https://user.github.io/repo', config)).toBe('site.eth')
    expect(on('https://user.github.io/repo/#/route', config)).toBe('site.eth/#/route')
    expect(on('https://user.github.io/repo/a/b/', { ...config, mount: '/repo/' })).toBe('site.eth/a/b/')
  })

  it('keeps the whole path when it is not under the mount or the mount is no path', () => {
    expect(on('https://user.github.io/repository/x', { address: 'site.eth', mount: '/repo' })).toBe('site.eth/repository/x')
    expect(on('https://user.github.io/other/x', { address: 'site.eth', mount: '/repo' })).toBe('site.eth/other/x')
    expect(on('https://user.github.io/repo/x', { address: 'site.eth', mount: 'repo' })).toBe('site.eth/repo/x')
    expect(on('https://user.github.io/repo/x', { address: 'site.eth', mount: '/re?po' })).toBe('site.eth/repo/x')
  })
})

describe('which of the two wins', () => {
  it('is the address the visitor is on, because a CID address is that exact build', () => {
    expect(core.targetOf(at('https://vitalik.eth.limo/a'), { address: 'other.eth' })).toBe('vitalik.eth/a')
    expect(core.targetOf(at(`https://ipfs.io/ipfs/${CID}/a`), { address: 'other.eth' })).toBe(`ipfs://${CID}/a`)
  })

  it('is the declared one when what the visitor is on maps to a name the browser would refuse', () => {
    expect(core.targetOf(at('https://a_b.eth.limo/x'), { address: 'site.eth' })).toBe('site.eth/x')
    expect(core.targetOf(at('https://a_b.eth.limo/x'), {})).toBe(none)
  })

  it('does not strip the declared mount from a gateway address, whose mount is its own', () => {
    expect(core.targetOf(at('https://vitalik.eth.limo/repo/x'), { address: 'site.eth', mount: '/repo' })).toBe('vitalik.eth/repo/x')
  })
})

describe('the mount, which keeps two sites on one origin apart', () => {
  const mount = (address: string, config: Partial<Config> = {}): string => core.mountOf(at(address), config)

  it('is the gateway path of a site on a path gateway', () => {
    expect(mount(`https://ipfs.io/ipfs/${CID}/a/b`)).toBe(`/ipfs/${CID}`)
    expect(mount(`https://ipfs.io/ipfs/${CID}`)).toBe(`/ipfs/${CID}`)
    expect(mount(`http://127.0.0.1:8080/ipns/${KEY}/x`)).toBe(`/ipns/${KEY}`)
    expect(mount(`https://ipfs.io/ipfs/${CID}/a`, { mount: '/other' })).toBe(`/ipfs/${CID}`)
  })

  it('differs for two sites on one gateway', () => {
    const other = 'bafybeiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    expect(mount(`https://ipfs.io/ipfs/${CID}/`)).not.toBe(mount(`https://ipfs.io/ipfs/${other}/`))
  })

  it('is empty for a site that has its own origin', () => {
    expect(mount('https://vitalik.eth.limo/a')).toBe('')
    expect(mount(`https://${CID}.ipfs.dweb.link/a`)).toBe('')
    expect(mount('https://example.com/a')).toBe('')
    expect(mount('https://vitalik.eth.limo/a', { mount: '/repo' })).toBe('')
  })

  it('is the declared mount where there is no gateway, without a trailing slash', () => {
    expect(mount('https://user.github.io/repo/x', { mount: '/repo' })).toBe('/repo')
    expect(mount('https://user.github.io/repo/x', { mount: '/repo/' })).toBe('/repo')
    expect(mount('https://user.github.io/repo/x', { mount: '/' })).toBe('')
    expect(mount('https://user.github.io/repo/x', { mount: 'repo' })).toBe('')
  })
})

describe('the name the person is told', () => {
  it.each([
    ['vitalik.eth', 'vitalik.eth'],
    ['vitalik.eth/a?x=1#top', 'vitalik.eth'],
    [`ipfs://${CID}/a`, `ipfs://${CID}`],
    ['ipns://docs.ipfs.tech?x=1', 'ipns://docs.ipfs.tech'],
    ['', '']
  ])('%s is %s', (target, name) => {
    expect(core.nameOf(target)).toBe(name)
  })
})
