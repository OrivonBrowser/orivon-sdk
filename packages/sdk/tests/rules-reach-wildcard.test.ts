// What a declared `*.example.com` of `capabilities.net.https.connect` reaches, as `check` matches the servers a site's pages and scripts name:
// every name under the domain, never the domain itself, and nothing for a pattern the manifest may not write.
import { describe, expect, it } from 'vitest'
import { declares, serverOf } from '../src/rules/reach-net.ts'
import type { Server } from '../src/rules/reach-net.ts'

const server = (address: string): Server => serverOf(address) as Server

describe('what a declared pattern reaches', () => {
  const reaches = (pattern: string, address: string, reserved: readonly number[] = []): boolean => declares([pattern], server(address), reserved)

  it('is every name with one label or more before the domain, and never the domain itself', () => {
    expect(reaches('*.example.com:443', 'https://a.example.com/')).toBe(true)
    expect(reaches('*.example.com:443', 'https://a.b.example.com/x?y=1')).toBe(true)
    expect(reaches('*.example.com:443', 'https://rr3---sn-abc.example.com/videoplayback')).toBe(true)
    expect(reaches('*.example.com:443', 'https://example.com/')).toBe(false)
  })

  it('is no name that merely ends in the same letters, and no name the domain is only part of', () => {
    expect(reaches('*.example.com:443', 'https://evil-example.com/')).toBe(false)
    expect(reaches('*.example.com:443', 'https://notexample.com/')).toBe(false)
    expect(reaches('*.example.com:443', 'https://a.example.com.evil.org/')).toBe(false)
    expect(reaches('*.example.com:443', 'https://example.org/')).toBe(false)
  })

  it('is read after the same normalising a name gets: letters in lower case, no root dot, an internationalised name by its A-label', () => {
    expect(reaches('*.example.com:443', 'https://A.EXAMPLE.Com/')).toBe(true)
    expect(reaches('*.example.com:443', 'https://a.example.com./')).toBe(true)
    expect(reaches('*.Example.COM.:443', 'https://a.example.com/')).toBe(true)
    expect(declares(['*.example.com:443'], { name: 'A.Example.COM.:443', host: 'A.Example.COM.', port: 443 }, [])).toBe(true)
    expect(reaches('*.xn--bcher-kva.de:443', 'https://shop.bücher.de/')).toBe(true)
    expect(reaches('*.xn--bcher-kva.de:443', 'https://bücher.de/')).toBe(false)
  })

  it('holds the port as it holds a name\'s: one number, a range or `*`', () => {
    expect(reaches('*.example.com:443', 'https://a.example.com:8443/')).toBe(false)
    expect(reaches('*.example.com:8443', 'https://a.example.com:8443/')).toBe(true)
    expect(reaches('*.example.com:8000-8999', 'https://a.example.com:8443/')).toBe(true)
    expect(reaches('*.example.com:*', 'https://a.example.com:8443/')).toBe(true)
  })

  it('is nothing for a pattern the manifest may not write, so a refused one declares no server', () => {
    expect(reaches('*.co.uk:443', 'https://shop.co.uk/')).toBe(false)
    expect(reaches('*.github.io:443', 'https://alice.github.io/')).toBe(false)
    expect(reaches('*.com:443', 'https://example.com/')).toBe(false)
    expect(reaches('a.*.example.com:443', 'https://a.b.example.com/')).toBe(false)
    expect(reaches('*example.com:443', 'https://a.example.com/')).toBe(false)
    expect(reaches('**.example.com:443', 'https://a.example.com/')).toBe(false)
    expect(reaches('*.localhost:443', 'https://a.localhost/')).toBe(false)
    expect(reaches('*.-a.example.com:443', 'https://x.-a.example.com/')).toBe(false)
  })

  it('is never a name under localhost, which Orivon answers with this computer and never asks DNS for', () => {
    expect(reaches('*.example.localhost:443', 'https://a.example.localhost/')).toBe(false)
    expect(reaches('*.example.com:443', 'https://a.localhost/')).toBe(false)
  })

  it('leaves what a name\'s pattern and `*` reached as it was', () => {
    expect(reaches('a.example.com:443', 'https://a.example.com/')).toBe(true)
    expect(reaches('a.example.com:443', 'https://b.example.com/')).toBe(false)
    expect(reaches('*:443', 'https://anything.example.net/')).toBe(true)
  })
})

describe('what a declared pattern reaches on a reserved port', () => {
  const RESERVED = [25, 6667, 6697]
  const reaches = (pattern: string, address: string): boolean => declares([pattern], server(address), RESERVED)

  it('is only what writes the port as one number: a * port and a range that holds it reach nothing, whatever the host', () => {
    for (const pattern of ['*:*', '*:6660-6699', '*.example.com:*', '*.example.com:6000-7000', 'a.example.com:*', 'a.example.com:6697-6698']) expect(reaches(pattern, 'https://a.example.com:6697/'), pattern).toBe(false)
    for (const pattern of ['*:6697', '*:6697-6697', '*.example.com:6697', 'a.example.com:6697']) expect(reaches(pattern, 'https://a.example.com:6697/'), pattern).toBe(true)
  })

  it('is judged for each pattern: the port one pattern names does not stand for the host of another', () => {
    expect(declares(['b.example.com:6697', '*:*'], server('https://a.example.com:6697/'), RESERVED)).toBe(false)
    expect(declares(['*:6697', 'b.example.com:*'], server('https://b.example.com:6697/'), RESERVED)).toBe(true)
    expect(declares(['*:6667', 'a.example.com:*'], server('https://a.example.com:6697/'), RESERVED)).toBe(false)
  })

  it('leaves every other port as it was, and every port as it was where none is reserved', () => {
    expect(reaches('*:*', 'https://a.example.com:8443/')).toBe(true)
    expect(reaches('*:6000-7000', 'https://a.example.com:6500/')).toBe(true)
    expect(reaches('*.example.com:*', 'https://a.example.com/')).toBe(true)
    expect(declares(['*:*'], server('https://a.example.com:6697/'), [])).toBe(true)
  })
})

describe('what a wildcard never reaches', () => {
  const reaches = (pattern: string, address: string): boolean => declares([pattern], server(address), [])
  /** This computer by name or address, and each kind of address that is no public one: a `*` never declares them, as Orivon refuses them for a `*`. */
  const INSIDE = [
    'https://localhost/', 'https://app.localhost/', 'https://a.b.localhost:8443/', 'https://LOCALHOST./',
    'https://127.0.0.1/', 'https://127.1.2.3/', 'https://[::1]/', 'https://[::ffff:127.0.0.1]/',
    'https://10.0.0.1/', 'https://172.16.0.1/', 'https://172.31.255.255/', 'https://192.168.1.5/', 'https://[fd00::1]/',
    'https://169.254.169.254/', 'https://[fe80::1]/', 'https://0.0.0.0/', 'https://224.0.0.1/', 'https://255.255.255.255/',
    'https://100.64.0.1/', 'https://198.18.0.1/', 'https://192.0.2.1/', 'https://240.0.0.1/', 'https://[2001:db8::1]/'
  ]

  it('is this computer and every address that is no public one, for a `*` host with any port', () => {
    for (const address of INSIDE) for (const pattern of ['*:*', '*:443', '*:1-65535']) expect(reaches(pattern, address), `${pattern} ${address}`).toBe(false)
  })

  it('is an address in any spelling the address reader parses: a server written as a number is the address it stands for', () => {
    for (const host of ['2130706433', '0x7f.1', '0177.0.0.1', '017700000001', '3232235781']) {
      expect(declares(['*:443'], { name: `${host}:443`, host, port: 443 }, []), host).toBe(false)
    }
  })

  it('is reached by a pattern that writes the host: a name, an address or a bracketed IPv6 address', () => {
    for (const [pattern, address] of [['localhost:443', 'https://localhost/'], ['app.localhost:443', 'https://app.localhost/'], ['127.0.0.1:443', 'https://127.0.0.1/'], ['192.168.1.5:443', 'https://192.168.1.5/'], ['[::1]:443', 'https://[::1]/'], ['169.254.169.254:443', 'https://169.254.169.254/']] as const) {
      expect(reaches(pattern, address), pattern).toBe(true)
    }
    expect(reaches('localhost:443', 'https://app.localhost/')).toBe(false)
    expect(reaches('192.168.1.5:443', 'https://192.168.1.6/')).toBe(false)
  })

  it('is judged for each pattern: a named host beside a wildcard declares that host and no other', () => {
    expect(declares(['localhost:443', '*:443'], server('https://127.0.0.1/'), [])).toBe(false)
    expect(declares(['127.0.0.1:443', '*:*'], server('https://192.168.1.5/'), [])).toBe(false)
    expect(declares(['*:*', '127.0.0.1:443'], server('https://127.0.0.1/'), [])).toBe(true)
  })

  it('leaves a public name, a public address and a name only its answer settles reached by `*`: Orivon judges that one by what it resolves to when the page asks', () => {
    for (const address of ['https://a.example.com/', 'https://93.184.216.34/', 'https://[2606:2800:220:1:248:1893:25c8:1946]/', 'https://[::ffff:8.8.8.8]/', 'https://nas.local/', 'https://printer/', 'https://a.example.com.localhost.example.org/']) {
      expect(reaches('*:443', address), address).toBe(true)
    }
  })

  it('is no name under localhost for a sub-domain wildcard either, and every other name under the domain as before', () => {
    expect(reaches('*.example.com:443', 'https://a.example.com/')).toBe(true)
    expect(reaches('*.example.localhost:443', 'https://a.example.localhost/')).toBe(false)
    expect(declares(['*.example.com:443'], { name: 'a.localhost:443', host: 'a.localhost', port: 443 }, [])).toBe(false)
  })
})
