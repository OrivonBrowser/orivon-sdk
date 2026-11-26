// What `preview` answers a path with, held to the browser's own vectors: each `it` is named for the test of the browser it
// takes its expectation from (src/loader/serve/tests/path.test.ts, serve.test.ts, content-type.test.ts and
// src/broker/policy/tests/canonical-path.test.ts at the commit the SDK is synced at), and quotes that name. The decision
// itself is the browser's own file, synced; nothing here restates a rule that is not one of its vectors.
import { describe, expect, it } from 'vitest'
import { answerRequest, holdSite } from '../src/preview/answer.ts'
import type { Answer } from '../src/preview/answer.ts'
import type { BundleFile } from '../src/bundle/walk.ts'

const ORIGIN = 'http://127.0.0.1:4781'

/** The headers Chromium sends on a document navigation, as the browser's own test writes them. */
const NAVIGATION_HEADERS = {
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'upgrade-insecure-requests': '1'
}

const fileOf = (relative: string): BundleFile => ({ relative, canonical: `/${relative.replace(/ /g, '%20')}`, absolute: `/site/${relative}`, size: 1 })

/** A folder that holds `names` (and the manifest), whose entry is `entry`. */
const held = (names: readonly string[], entry: unknown = 'index.html') => holdSite([...names, '.well-known/orivon.json'].map(fileOf), entry)

/** The answer to the request line `path`, as the server asks it: the address as written, never as a URL parser would tidy it, and the headers the browser would send. */
const ask = (site: ReturnType<typeof held>, path: string, headers: Record<string, string> = {}): Answer => answerRequest(site, `${ORIGIN}${path}`, new Headers(headers))

describe('path.test.ts: isNavigationRequest', () => {
  const site = held(['index.html'])

  it('"recognises Chromium\'s navigation headers, and not a subresource\'s"', () => {
    expect(ask(site, '/x', NAVIGATION_HEADERS)).toMatchObject({ status: 200, why: 'route' })
    expect(ask(site, '/x', { accept: '*/*' }).status).toBe(404)
    expect(ask(site, '/x').status).toBe(404)
  })

  it('"lets Sec-Fetch-Mode decide whenever it is present"', () => {
    expect(ask(site, '/x', { ...NAVIGATION_HEADERS, 'sec-fetch-mode': 'cors' }).status).toBe(404)
    expect(ask(site, '/x', { 'sec-fetch-mode': 'navigate' })).toMatchObject({ status: 200, why: 'route' })
  })
})

describe('path.test.ts: resolveRequestPath, history fallback and a subdirectory entry', () => {
  it('"a navigation to an unpinned route serves the entry; a subresource request for it is still denied"', () => {
    const site = held(['index.html', 'assets/app.js'])
    expect(ask(site, '/settings/profile', NAVIGATION_HEADERS)).toMatchObject({ status: 200, file: { relative: 'index.html' }, why: 'route' })
    expect(ask(site, '/settings/profile').status).toBe(404)
  })

  it('"a navigation to an unpinned FILE (it has an extension) is still denied -- a missing chunk is a 404, not the entry"', () => {
    expect(ask(held(['index.html']), '/assets/missing.js', NAVIGATION_HEADERS).status).toBe(404)
  })

  it('"a pinned path is served as itself even on a navigation"', () => {
    expect(ask(held(['index.html', 'about.html']), '/about.html', NAVIGATION_HEADERS)).toMatchObject({ status: 200, file: { relative: 'about.html' }, why: 'file' })
  })

  it('"/ redirects to an entry in a subdirectory, so the entry\'s relative URLs resolve against its own directory"', () => {
    expect(ask(held(['app/index.html'], 'app/index.html'), '/')).toMatchObject({ status: 302, location: '/app/index.html', file: { relative: 'app/index.html' } })
  })
})

describe('serve.test.ts: resolveRequestPath', () => {
  const site = held(['index.html', 'app.js'])

  it('"maps the bare root to the entry path, when the entry is pinned"', () => {
    expect(ask(site, '/')).toMatchObject({ status: 200, file: { relative: 'index.html' }, why: 'root' })
  })

  it('"denies the root when the entry path is not itself pinned"', () => {
    expect(ask(held(['app.js'], 'not-actually-pinned.html'), '/').status).toBe(404)
  })

  it('"denies the root when entryPath itself is null (an unresolvable entry)"', () => {
    expect(ask(held(['index.html'], null), '/').status).toBe(404)
    expect(ask(held(['index.html'], '..'), '/').status).toBe(404)
  })

  it('"serves an exact pinned path outside the root"', () => {
    expect(ask(site, '/index.html')).toMatchObject({ status: 200, file: { relative: 'index.html' }, why: 'file' })
  })

  it('"THE FAIL-CLOSED RULE: denies a path that is structurally valid but simply not in the pinned set"', () => {
    expect(ask(site, '/not-pinned.js').status).toBe(404)
    expect(ask(site, '/not-pinned.js', NAVIGATION_HEADERS).status).toBe(404)
  })

  it('"denies a directory-ish path other than the bare root -- no directory index fallback beyond "/""', () => {
    const folders = held(['index.html', 'about/index.html'])
    expect(ask(folders, '/about/').status).toBe(404)
    expect(ask(folders, '/subdir/').status).toBe(404)
  })

  it('answers the entry, and not the folder\'s own index.html, to a navigation to a folder at this commit', () => {
    expect(ask(held(['index.html', 'about/index.html']), '/about/', NAVIGATION_HEADERS)).toMatchObject({ status: 200, file: { relative: 'index.html' }, why: 'route' })
  })

  it('"never serves the pin record itself -- "/pin.json" is not a canonical asset path any bundle can pin"', () => {
    expect(ask(site, '/pin.json').status).toBe(404)
  })

  it('"serves "/" as the manifest\'s entry, with the right content and Content-Type", and "a pinned asset at its own path"', () => {
    expect(ask(site, '/')).toMatchObject({ status: 200, type: 'text/html; charset=utf-8' })
    expect(ask(site, '/app.js')).toMatchObject({ status: 200, type: 'text/javascript; charset=utf-8' })
  })
})

describe('content-type.test.ts: contentTypeFor', () => {
  it('"maps a known extension to its Content-Type" and "is conservative (DEFAULT_CONTENT_TYPE) for an unrecognised extension"', () => {
    const site = held(['logo.svg', 'module.wasm', 'data.unknownext', 'README', 'evil%2Ejs'])
    expect(ask(site, '/logo.svg')).toMatchObject({ type: 'image/svg+xml' })
    expect(ask(site, '/module.wasm')).toMatchObject({ type: 'application/wasm' })
    expect(ask(site, '/data.unknownext')).toMatchObject({ type: 'application/octet-stream' })
    expect(ask(site, '/README')).toMatchObject({ type: 'application/octet-stream' })
  })
})

describe('canonical-path.test.ts: canonicalAssetPath', () => {
  const site = held(['index.html', 'evil.js', 'a/b.js', '..foo/bar.js', 'a.js', 'docs/a b.css'])

  it('"rejects a full URL carrying a literal dot segment, rather than resolving it"', () => {
    expect(ask(site, '/a/../evil.js').status).toBe(404)
    expect(ask(site, '/./evil.js').status).toBe(404)
  })

  it('"rejects a full URL carrying a percent-encoded dot segment", and "regardless of hex case", and does not hand back the laundered /evil.js', () => {
    expect(ask(site, '/%2e%2e/evil.js').status).toBe(404)
    expect(ask(site, '/a/%2e%2e/%2e%2e/evil.js').status).toBe(404)
    expect(ask(site, '/%2E%2e/evil.js').status).toBe(404)
  })

  it('"does not reject a segment that merely starts with dots" and "does not reject a dot segment appearing only in the query string"', () => {
    expect(ask(site, '/..foo/bar.js')).toMatchObject({ status: 200, file: { relative: '..foo/bar.js' } })
    expect(ask(site, '/a.js?next=..%2F..')).toMatchObject({ status: 200, file: { relative: 'a.js' } })
  })

  it('"preserves percent-encoding rather than decoding it": a name with a space is requested at its escaped path, and an alias of it is not that file', () => {
    expect(ask(site, '/docs/a%20b.css')).toMatchObject({ status: 200, file: { relative: 'docs/a b.css' } })
    expect(ask(site, '/docs/a%2520b.css').status).toBe(404)
    expect(ask(site, '/%61/b.js').status).toBe(404)
  })

  it('"a path containing a NUL byte" and "a C0 control character" name nothing', () => {
    expect(ask(site, '/a.js%00').status).toBe(404)
    expect(ask(site, '/a%00.js').status).toBe(404)
    expect(ask(site, '/a%1F.js').status).toBe(404)
  })

  it('a backslash is a slash to a URL parser, so it names the file the slash would, and an encoded one names nothing', () => {
    expect(ask(site, '/a\\b.js')).toMatchObject({ status: 200, file: { relative: 'a/b.js' } })
    expect(ask(site, '/a%5Cb.js').status).toBe(404)
  })

  it('"rejects an over-length path"', () => {
    expect(ask(site, `/${'a'.repeat(2000)}.js`).status).toBe(404)
  })
})

describe('what the folder holds is what is pinned', () => {
  it('leaves the ddoc out, as the bundle leaves it out, and answers the manifest with the folder\'s own file', () => {
    const site = holdSite(['index.html', '.well-known/orivon.json', '.well-known/orivon-ddoc.json'].map(fileOf), 'index.html')
    expect(ask(site, '/.well-known/orivon.json')).toMatchObject({ status: 200, file: { relative: '.well-known/orivon.json' }, type: 'application/json; charset=utf-8' })
    expect(ask(site, '/.well-known/orivon-ddoc.json').status).toBe(404)
  })
})
