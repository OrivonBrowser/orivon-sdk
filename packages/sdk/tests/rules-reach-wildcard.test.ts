// What a declared `*.example.com` of `capabilities.net.https.connect` reaches, as `check` matches the servers a site's pages and scripts name:
// every name under the domain, never the domain itself, and nothing for a pattern the manifest may not write.
import { describe, expect, it } from 'vitest'
import { declares, serverOf } from '../src/rules/reach-net.ts'
import type { Server } from '../src/rules/reach-net.ts'

const server = (address: string): Server => serverOf(address) as Server

describe('what a declared pattern reaches', () => {
  const reaches = (pattern: string, address: string): boolean => declares([pattern], server(address))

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
    expect(declares(['*.example.com:443'], { name: 'A.Example.COM.:443', host: 'A.Example.COM.', port: 443 })).toBe(true)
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
