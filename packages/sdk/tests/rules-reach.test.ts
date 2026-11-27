// What a built site does in some places only: addresses that leave the folder, pages in folders, files only another host reads,
// source maps, and servers the manifest does not declare. Every expectation names the file, the level and the line.
import { cpSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { reachRules } from '../src/rules/reach.ts'
import { scriptServers } from '../src/rules/reach-net.ts'
import type { CompatEntry } from '../src/compat.ts'
import { hint, warning } from '../src/findings.ts'
import type { Finding } from '../src/findings.ts'
import { MANIFEST_PATH, diskSite } from '../src/site.ts'
import type { Site } from '../src/site.ts'
import * as words from '../src/words.ts'
import { MAX_ASSET_BYTES, MAX_BUNDLE_BYTES } from '../src/synced/bundle-hash.ts'
import { BASE_MANIFEST } from './bundle-fixtures.ts'
import { project, run, temporary } from './bundle-support.ts'
import { CONFIG, FIXTURES, REAL, TABLE, memorySite } from './support.ts'

const MANIFEST = { orivonApiVersion: 0, id: 'com.example.site', name: 'Site', version: '1.0.0', entry: 'index.html' }

/** An Orivon synced before the script sources its pages are served with were recorded: the pages rule says nothing of a script's address. */
const NO_POLICY: CompatEntry = ((): CompatEntry => {
  const older = structuredClone(REAL)
  delete older.pagePolicy
  return older
})()

function over (site: Site, capabilities?: Record<string, unknown>, target: CompatEntry = REAL): Finding[] {
  const manifest = capabilities === undefined ? { ...MANIFEST } : { ...MANIFEST, capabilities }
  return reachRules({ manifest, site, config: CONFIG, target, entries: TABLE, definedHere: new Set<string>() })
}

const reach = (files: Record<string, string | Buffer>, capabilities?: Record<string, unknown>, target?: CompatEntry): Finding[] => over(memorySite(files), capabilities, target)
const connect = (...patterns: unknown[]): Record<string, unknown> => ({ net: { https: { connect: patterns } } })
const page = (body: string): string => `<!doctype html>\n<html>\n<head>\n<title>t</title>\n</head>\n<body>\n${body}\n</body>\n</html>\n`

describe('an address that starts with a slash', () => {
  it('is counted once for the page, with the first address and its line, over every attribute a browser loads from', () => {
    const text = [
      '<!doctype html>',
      '<html>',
      '<head>',
      '<link rel="icon" href="/favicon.svg">',
      '<link rel="stylesheet" href="/css/app.css">',
      '<script src="/js/app.js"></script>',
      '<!-- <img src="/in-a-comment.png"> -->',
      '</head>',
      '<body>',
      '<img src="/a.png" srcset="/a1.png 1x, /a2.png 2x">',
      '<picture><source srcset="/s.webp" type="image/webp"></picture>',
      '<video src="/v.mp4"></video><audio src="/a.mp3"></audio>',
      '<iframe src="/frame.html"></iframe>',
      '<form action="/send"></form>',
      '<a href="/about">About</a>',
      '<a href="//cdn.example.com/x">other host</a>',
      '<a href="data:text/plain,/x">data</a>',
      '<a href="./here">relative</a><a href="there">relative</a><a href="#top">fragment</a><a href="/\\evil">scheme-relative</a>',
      '<template><img src="/inert.png"></template>',
      '</body>',
      '</html>'
    ].join('\n')
    expect(reach({ 'index.html': text, 'css/app.css': '', 'js/app.js': '' })).toEqual([warning('index.html', words.reachRootAddresses(12, '/favicon.svg', 4))])
  })

  it.each([
    ['<img src="/x.png">', 1, '/x.png'],
    ['<img srcset="/x.png 1x, /y.png 2x">', 2, '/x.png'],
    ['<img srcset="x.png 1x,/y.png 2x">', 1, '/y.png'],
    ['<img src="/x.png" srcset="/x.png 1x, /y.png 2x">', 3, '/x.png'],
    ['<video><source src="/x.mp4"></video>', 1, '/x.mp4'],
    ['<link rel="preload" as="font" href="/f.woff2">', 1, '/f.woff2'],
    ['<link rel="canonical" href="/here">', 1, '/here'],
    ['<a href="/">home</a>', 1, '/'],
    ['<a href="  /spaced">home</a>', 1, '/spaced'],
    ['<img src="//host/x.png">', 0, ''],
    ['<img src="data:image/png;base64,AAAA">', 0, ''],
    ['<img src="x.png">', 0, ''],
    ['<img src="">', 0, ''],
    ['<div data-src="/x.png"></div>', 0, ''],
    ['<template><a href="/x">inert</a></template>', 0, ''],
    ['<!-- <a href="/x">commented</a> -->', 0, '']
  ])('reads %s as %i address(es)', (body, count, first) => {
    expect(reach({ 'index.html': page(body) })).toEqual(count === 0 ? [] : [warning('index.html', words.reachRootAddresses(count, first, 7))])
  })

  it('is said once for the page when the page writes <base href="/">, in place of every address', () => {
    const text = page('<base href="/"><img src="/a.png"><script src="/b.js"></script>')
    expect(reach({ 'index.html': text, 'b.js': '' })).toEqual([warning('index.html', words.reachRootBase(7, '/'))])
    expect(reach({ 'index.html': page('<base href="/docs/"><img src="x.png">') })).toEqual([warning('index.html', words.reachRootBase(7, '/docs/'))])
    expect(reach({ 'index.html': page('<base href="./"><img src="x.png"><base href="/">') })).toEqual([])
    expect(reach({ 'index.html': page('<base href="https://cdn.example.com/"><img src="x.png">') })).toEqual([])
  })

  it('is read in a style sheet: url(...) and @import, past comments and strings', () => {
    const css = [
      '@import "/base.css";',
      '@import url(\'/theme.css\');',
      '@import url(/print.css) print;',
      '/* url(/commented.png) */',
      '.a { background: url(/img/a.png) }',
      '.b { background: url( "/img/b.png" ) }',
      '.c { content: "url(/in-a-string.png)" }',
      '.d { background: url(//cdn.example.com/c.png) }',
      '.e { background: url(data:image/png;base64,AAAA) }',
      '.f { background: url(#frag) }',
      '.g { background: url(./rel.png) url(rel2.png) }',
      '.h { background-image: image-set("/missed.png" 1x) }'
    ].join('\n')
    expect(reach({ 'css/app.css': css })).toEqual([warning('css/app.css', words.reachRootAddresses(5, '/base.css', 1))])
  })

  it('is read in a <style> element and a style attribute of a page, at their lines', () => {
    const text = page('<style>\n@font-face { src: url(/f.woff2) }\n</style>\n<div style="background: url(/b.png)"></div>')
    expect(reach({ 'index.html': text })).toEqual([warning('index.html', words.reachRootAddresses(2, '/f.woff2', 8))])
  })

  it('is told for each file, in the order of the files, and not for a page that has none', () => {
    const found = reach({ 'a.html': page('<img src="/x.png">'), 'b.html': page('<img src="x.png">'), 'c.css': 'a { background: url(/y.png) }' })
    expect(found).toEqual([warning('a.html', words.reachRootAddresses(1, '/x.png', 7)), warning('c.css', words.reachRootAddresses(1, '/y.png', 1))])
  })

  it('leaves a page and a style sheet in a folder the bundle does not hold alone', () => {
    expect(reach({ '.hidden/index.html': page('<img src="/x.png">'), '.git/a.css': 'a{background:url(/x.png)}' })).toEqual([])
  })

  it('words it so that a reader knows where it works and where it does not', () => {
    expect(words.reachRootAddresses(1, '/a.png', 7)).toBe('1 address begins with "/", the first, "/a.png", on line 7: an address that begins with "/" works where the site is the root of its address, as it is under a name when Orivon opens an installed site, and answers nothing under a path such as a gateway\'s /ipfs/<cid>/')
    expect(words.reachRootAddresses(3, '/a.png', 7)).toBe('3 addresses begin with "/", the first, "/a.png", on line 7: an address that begins with "/" works where the site is the root of its address, as it is under a name when Orivon opens an installed site, and answers nothing under a path such as a gateway\'s /ipfs/<cid>/')
  })
})

describe('an address that several files hold', () => {
  const icon = '/favicon.ico?favicon.117ezoe8m31dk.ico'
  /** A page the way a framework writes it: one line, the icon first. */
  const written = (...addresses: string[]): string => `<!DOCTYPE html><html><head><link rel="icon" href="${icon}"/>${addresses.map((address) => `<img src="${address}"/>`).join('')}</head><body></body></html>`
  const NEXT = { 'index.html': written('/next.svg', '/vercel.svg', '/globe.svg'), 'about.html': written(), '404.html': written(), '_not-found.html': written() }

  it('is said once with the first three files and a count, and a file keeps the sentence for the addresses it holds alone', () => {
    expect(reach(NEXT)).toEqual([
      warning('404.html', words.reachRootShared(1, icon, ['404.html', '_not-found.html', 'about.html'], 4)),
      warning('index.html', words.reachRootAddresses(3, '/next.svg', 1))
    ])
  })

  it('is said for the files that hold it and no other, and each address of two pages that differ stays with its page', () => {
    expect(reach({ 'a.html': written('/a.png'), 'b.html': written('/b.png') })).toEqual([
      warning('a.html', words.reachRootShared(1, icon, ['a.html', 'b.html'], 2)),
      warning('a.html', words.reachRootAddresses(1, '/a.png', 1)),
      warning('b.html', words.reachRootAddresses(1, '/b.png', 1))
    ])
    expect(reach({ 'a.html': page('<img src="/a.png">'), 'b.html': page('<img src="/b.png">') })).toEqual([warning('a.html', words.reachRootAddresses(1, '/a.png', 7)), warning('b.html', words.reachRootAddresses(1, '/b.png', 7))])
    expect(reach({ 'a.html': page('<img src="/a.png"><img src="/s.png">'), 'b.html': page('<img src="/s.png">'), 'c.html': page('<img src="/s.png"><img src="/c.png">') })).toEqual([
      warning('a.html', words.reachRootShared(1, '/s.png', ['a.html', 'b.html', 'c.html'], 3)),
      warning('a.html', words.reachRootAddresses(1, '/a.png', 7)),
      warning('c.html', words.reachRootAddresses(1, '/c.png', 7))
    ])
  })

  it('is one sentence for the addresses held by the same files, and one for each other set of files', () => {
    const two = '<img src="/x.png"><img src="/y.png">'
    const found = reach({ 'a.html': page(`${two}<img src="/z.png">`), 'b.html': page(two), 'c.html': page('<img src="/z.png">') })
    expect(found).toEqual([
      warning('a.html', words.reachRootShared(2, '/x.png', ['a.html', 'b.html'], 2)),
      warning('a.html', words.reachRootShared(1, '/z.png', ['a.html', 'c.html'], 2))
    ])
  })

  it('counts a file once for an address it writes twice, reads a style sheet like a page, and leaves a page with <base href="/"> to its own sentence', () => {
    expect(reach({ 'a.html': page('<img src="/x.png"><img src="/x.png">'), 'b.html': page('<img src="/y.png">') })).toEqual([warning('a.html', words.reachRootAddresses(2, '/x.png', 7)), warning('b.html', words.reachRootAddresses(1, '/y.png', 7))])
    expect(reach({ 'a.html': page('<img src="/x.png">'), 'b.css': 'a{background:url(/x.png)}' })).toEqual([warning('a.html', words.reachRootShared(1, '/x.png', ['a.html', 'b.css'], 2))])
    expect(reach({ 'a.html': page('<img src="/x.png">'), 'b.html': page('<base href="/"><img src="/x.png">'), 'c.html': page('<img src="/x.png">') })).toEqual([
      warning('a.html', words.reachRootShared(1, '/x.png', ['a.html', 'c.html'], 2)),
      warning('b.html', words.reachRootBase(7, '/'))
    ])
  })
})

describe('the trees the frameworks write, as committed', () => {
  const tree = (name: string): Site => diskSite(`${FIXTURES}site-outputs/${name}`)

  it('say nothing of a Vite build, whose addresses are relative, and of the trees that name none', () => {
    for (const name of ['vite', 'handlers', 'import-map', 'inline-module', 'meta-policy']) expect(over(tree(name)), name).toEqual([])
  })

  it('tell of a Next export: the root-absolute addresses its pages hold in common once, and its pages in folders', () => {
    expect(over(tree('next-export'))).toEqual([
      warning('about/index.html', words.reachRootShared(4, '/_next/static/css/app.css', ['about/index.html', 'docs/guide/index.html', 'index.html'], 3)),
      warning('about/index.html', words.reachPages(2, ['about/index.html', 'docs/guide/index.html']))
    ])
  })

  it('tell of a <base href="/"> once for each page', () => {
    expect(over(tree('base-root'))).toEqual([
      warning('docs/page.html', words.reachRootBase(4, '/')),
      warning('index.html', words.reachRootBase(5, '/'))
    ])
  })
})

describe('more than one page', () => {
  it('is one warning naming how many pages stand below the root, with the first three', () => {
    const files = { 'index.html': page(''), 'about/index.html': page(''), 'docs/index.html': page(''), 'docs/guide/index.html': page(''), 'blog/index.html': page('') }
    expect(reach(files)).toEqual([warning('about/index.html', words.reachPages(4, ['about/index.html', 'blog/index.html', 'docs/guide/index.html']))])
  })

  it('is quiet for the one page at the root, and for pages that are not named index.html', () => {
    expect(reach({ 'index.html': page(''), 'about.html': page(''), 'docs/guide.html': page('') })).toEqual([])
  })

  it('reuses the sentence init says of it', () => {
    expect(words.reachPages(1, ['about/index.html'])).toBe(`1 page stands in a folder (about/index.html): ${words.MULTI_PAGE}`)
    expect(words.reachPages(5, ['a/index.html', 'b/index.html', 'c/index.html'])).toBe(`5 pages stand in folders (a/index.html, b/index.html, c/index.html, and 2 more): ${words.MULTI_PAGE}`)
  })
})

describe('files only another host reads', () => {
  it('are one hint listing those at the root of the site, in the order the SDK knows them', () => {
    const files = { '_redirects': '/a /b 301', 'netlify.toml': '', 'CNAME': 'example.com', '.htaccess': '', 'docs/_headers': '', 'index.html': page('') }
    expect(reach(files)).toEqual([hint('_redirects', words.reachOtherHost(['_redirects', 'netlify.toml', '.htaccess', 'CNAME']))])
  })

  it.each(['_redirects', '_headers', 'netlify.toml', 'vercel.json', '.htaccess', 'firebase.json', 'staticwebapp.config.json', '_routes.json', 'CNAME', '.nojekyll'])('knows %s', (name) => {
    expect(reach({ [name]: '' })).toEqual([hint(name, words.reachOtherHost([name]))])
  })

  it('are quiet when none is at the root', () => {
    expect(reach({ 'docs/_redirects': '', 'cname': '', 'index.html': page('') })).toEqual([])
  })

  it('are worded as what nothing reads', () => {
    expect(words.reachOtherHost(['_redirects'])).toBe('_redirects is written for another host: nothing in Orivon or on IPFS reads it, so a redirect, a header or a rewrite written there does not happen')
    expect(words.reachOtherHost(['_redirects', 'CNAME'])).toBe('_redirects, CNAME are written for another host: nothing in Orivon or on IPFS reads them, so a redirect, a header or a rewrite written there does not happen')
  })
})

describe('compressed twins', () => {
  it('are one hint with the count, for a .gz or .br copy that stands beside its file', () => {
    const files = { 'app.js': 'x', 'app.js.gz': 'x', 'app.js.br': 'x', 'css/a.css': 'x', 'css/a.css.br': 'x', 'lone.js.gz': 'x', 'notes.gz': 'x' }
    expect(reach(files)).toEqual([hint('app.js.br', words.reachTwins(3, 'app.js.br'))])
  })

  it('are quiet for an archive that has no file beside it', () => {
    expect(reach({ 'data.json.gz': 'x', 'index.html': page('') })).toEqual([])
  })

  it('are worded as what nothing serves', () => {
    expect(words.reachTwins(1, 'app.js.gz')).toBe('1 file is a .gz or .br copy of a file beside it (the first, app.js.gz): nothing serves it, and it counts toward the bundle\'s size')
    expect(words.reachTwins(3, 'app.js.gz')).toBe('3 files are a .gz or .br copy of a file beside them (the first, app.js.gz): nothing serves them, and they count toward the bundle\'s size')
  })
})

describe('source maps', () => {
  const bytes = (length: number): Buffer => Buffer.alloc(length, 97)

  it('are a hint, with the bytes and the two caps the bundle has, when they are more than a quarter of it', () => {
    expect(reach({ 'app.js': bytes(100), 'app.js.map': bytes(100) })).toEqual([hint(MANIFEST_PATH, words.reachSourceMaps(100, 200, MAX_ASSET_BYTES, MAX_BUNDLE_BYTES))])
  })

  it('are quiet at exactly a quarter, and below', () => {
    expect(reach({ 'app.js': bytes(75), 'app.js.map': bytes(25) })).toEqual([])
    expect(reach({ 'app.js': bytes(100), 'app.js.map': bytes(10) })).toEqual([])
  })

  it('count the maps of every folder, and leave out what the bundle leaves out', () => {
    const files = { 'a.js': bytes(10), 'x/b.css.map': bytes(5), 'y/c.js.map': bytes(5), '.hidden/big.bin': bytes(1000), '.well-known/orivon-ddoc.json': bytes(1000) }
    expect(reach(files)).toEqual([hint(MANIFEST_PATH, words.reachSourceMaps(10, 20, MAX_ASSET_BYTES, MAX_BUNDLE_BYTES))])
  })

  it('are worded with the caps in the units the bundle states them', () => {
    expect(words.reachSourceMaps(100, 200, 64 * 1024 * 1024, 512 * 1024 * 1024)).toBe('source maps (.map files) are 100 of the 200 bytes of this bundle, more than a quarter, and count toward the caps on its size: 64 MiB for one file and 512 MiB for the bundle')
  })
})

describe('a server the site reaches', () => {
  const at = (line: number, body: string): string => page(`${'\n'.repeat(line - 7)}${body}`)

  it('is a warning when a page loads from it and the manifest does not declare it', () => {
    expect(reach({ 'index.html': at(9, '<img src="https://cdn.example.com/a.png">') })).toEqual([warning('index.html', words.reachUndeclaredServer('cdn.example.com:443', 9))])
  })

  it('is quiet when capabilities.net.https.connect declares it, the way the browser matches a name', () => {
    const files = { 'index.html': page('<img src="https://CDN.example.com/a.png">') }
    for (const pattern of ['cdn.example.com:443', 'CDN.Example.com.:443', 'cdn.example.com:*', 'cdn.example.com:400-500', '*:443', '*:*']) expect(reach(files, connect(pattern)), pattern).toEqual([])
    expect(reach(files, connect('other.example.com:443', 'cdn.example.com:443'))).toEqual([])
  })

  it('is a warning when what the manifest declares does not name it: another port, a sub-glob, a mistake of type', () => {
    const files = { 'index.html': page('<img src="https://cdn.example.com:8443/a.png">') }
    const expected = [warning('index.html', words.reachUndeclaredServer('cdn.example.com:8443', 7))]
    expect(reach(files, connect('cdn.example.com:443'))).toEqual(expected)
    expect(reach(files, connect('*.example.com:*', 'example.com:8443', 'cdn.example.com', 7, null))).toEqual(expected)
    expect(reach(files, { net: { https: { connect: 'cdn.example.com:8443' } } })).toEqual(expected)
    expect(reach(files, { net: 3 })).toEqual(expected)
    expect(reach(files, connect('cdn.example.com:8443'))).toEqual([])
  })

  it('is a warning when a page names it in an attribute that loads, and not in one that waits for a click, loads nothing or names a WebSocket', () => {
    const body = [
      '<a href="https://docs.example.org/">docs</a>',
      '<form action="https://forms.example.org/post"></form>',
      '<link rel="canonical" href="https://canon.example.org/">',
      '<link rel="preconnect" href="https://pre.example.org">',
      '<link rel="alternate" href="https://alt.example.org/feed">',
      '<video src="wss://stream.example.com:8443/live"></video>',
      '<img srcset="https://one.example.net/a.png 1x, https://two.example.net/a.png 2x">',
      '<link rel="icon" href="https://icons.example.net/i.png">',
      '<link rel="preload" as="image" href="https://pre-img.example.net/i.png">'
    ].join('\n')
    expect(reach({ 'index.html': page(body) }).map((finding) => finding.what)).toEqual([
      words.reachUndeclaredServer('one.example.net:443', 13),
      words.reachUndeclaredServer('two.example.net:443', 13),
      words.reachUndeclaredServer('icons.example.net:443', 14),
      words.reachUndeclaredServer('pre-img.example.net:443', 15)
    ])
  })

  it('is a warning even when declared, when it is where a script, a style sheet or a frame comes from', () => {
    const body = '<script src="https://cdn.example.com/lib.js"></script>\n<link rel="stylesheet" href="https://fonts.example.net/css">\n<iframe src="https://embed.example.org/"></iframe>\n<link rel="modulepreload" href="https://mods.example.net/m.js">\n<link rel="preload" as="style" href="https://styles.example.net/s.css">'
    const declared = connect('cdn.example.com:443', 'fonts.example.net:443', 'embed.example.org:443', 'mods.example.net:443', 'styles.example.net:443')
    const expected = [
      warning('index.html', words.reachNeverFromServer('cdn.example.com:443', 7, 'script')),
      warning('index.html', words.reachNeverFromServer('fonts.example.net:443', 8, 'style sheet')),
      warning('index.html', words.reachNeverFromServer('embed.example.org:443', 9, 'frame')),
      warning('index.html', words.reachNeverFromServer('mods.example.net:443', 10, 'script')),
      warning('index.html', words.reachNeverFromServer('styles.example.net:443', 11, 'style sheet'))
    ]
    expect(reach({ 'index.html': page(body) }, declared, NO_POLICY)).toEqual(expected)
    expect(reach({ 'index.html': page(body) }, undefined, NO_POLICY)).toEqual(expected)
  })

  it('leaves a <script src> to the pages rule when the policy admits the site\'s own files only, and says all the rest', () => {
    const body = '<script src="https://cdn.example.com/lib.js"></script>\n<link rel="stylesheet" href="https://fonts.example.net/css">\n<iframe src="https://embed.example.org/"></iframe>\n<link rel="modulepreload" href="https://mods.example.net/m.js">\n<link rel="preload" as="script" href="https://pre.example.net/p.js">\n<script type="text/plain" src="https://data.example.net/d.txt"></script>'
    expect(reach({ 'index.html': page(body) })).toEqual([
      warning('index.html', words.reachNeverFromServer('fonts.example.net:443', 8, 'style sheet')),
      warning('index.html', words.reachNeverFromServer('embed.example.org:443', 9, 'frame')),
      warning('index.html', words.reachNeverFromServer('mods.example.net:443', 10, 'script')),
      warning('index.html', words.reachNeverFromServer('pre.example.net:443', 11, 'script')),
      warning('index.html', words.reachNeverFromServer('data.example.net:443', 12, 'script'))
    ])
  })

  it('says a script again when the policy admits a host, as it says one for an Orivon that records none', () => {
    const body = '<script src="https://cdn.example.com/lib.js"></script>'
    const wide = { ...REAL, pagePolicy: { scriptSources: ["'self'", 'https://cdn.example.com'] } }
    expect(reach({ 'index.html': page(body) }, undefined, wide)).toEqual([warning('index.html', words.reachNeverFromServer('cdn.example.com:443', 7, 'script'))])
  })

  it('is one finding for a server a page both shows and runs, and the stronger one is the one told', () => {
    const body = '<img src="https://cdn.example.com/a.png">\n<script src="https://cdn.example.com/lib.js"></script>'
    expect(reach({ 'index.html': page(body) }, undefined, NO_POLICY)).toEqual([warning('index.html', words.reachNeverFromServer('cdn.example.com:443', 8, 'script'))])
  })

  it('is one finding for a server whose script the pages rule says: what else the page shows of it', () => {
    const body = '<img src="https://cdn.example.com/a.png">\n<script src="https://cdn.example.com/lib.js"></script>\n<link rel="stylesheet" href="https://cdn.example.com/a.css">'
    expect(reach({ 'index.html': page(body) })).toEqual([warning('index.html', words.reachNeverFromServer('cdn.example.com:443', 9, 'style sheet'))])
  })

  it('is read in a style sheet: a font or an image by url(...), a style sheet by @import', () => {
    const css = '@import url(https://fonts.example.net/css);\n@font-face { src: url("https://files.example.net/f.woff2") }\n.a { background: url(https://files.example.net/b.png) }'
    expect(reach({ 'css/app.css': css })).toEqual([
      warning('css/app.css', words.reachNeverFromServer('fonts.example.net:443', 1, 'style sheet')),
      warning('css/app.css', words.reachUndeclaredServer('files.example.net:443', 2))
    ])
  })

  it('is told for at most five servers, then by a count', () => {
    const body = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name) => `<img src="https://${name}.example.com/x.png">`).join('\n')
    const found = reach({ 'index.html': page(body) })
    expect(found).toHaveLength(6)
    expect(found.slice(0, 5).map((finding) => finding.what)).toEqual(['a', 'b', 'c', 'd', 'e'].map((name, index) => words.reachUndeclaredServer(`${name}.example.com:443`, 7 + index)))
    expect(found[5]).toEqual(warning(MANIFEST_PATH, words.reachMoreServers(2)))
  })

  it('is told in order of its first appearance across the files', () => {
    const found = reach({ 'a.css': '.a{background:url(https://one.example.net/x.png)}', 'b.html': page('<img src="https://two.example.net/x.png">'), 'c.html': page('<img src="https://one.example.net/y.png">') })
    expect(found.map((finding) => `${finding.file} ${finding.what}`)).toEqual([
      `a.css ${words.reachUndeclaredServer('one.example.net:443', 1)}`,
      `b.html ${words.reachUndeclaredServer('two.example.net:443', 7)}`
    ])
  })

  it('is worded as what Orivon refuses', () => {
    expect(words.reachUndeclaredServer('cdn.example.com:443', 9)).toBe('line 9: loads from the server cdn.example.com:443, which capabilities.net.https.connect of the manifest does not declare: Orivon refuses a request to a server the manifest does not declare, so it does not load; add "cdn.example.com:443" to it')
    expect(words.reachNeverFromServer('cdn.example.com:443', 5, 'script')).toBe('line 5: a script loads from the server cdn.example.com:443, and Orivon serves an installed site\'s scripts, style sheets and frames from its own files only, whatever capabilities.net declares: it will not load, so put the file in the site folder')
    expect(words.reachMoreServers(1)).toBe('1 more server is named in the pages and style sheets of this site, and the same rules hold for it')
    expect(words.reachMoreServers(4)).toBe('4 more servers are named in the pages and style sheets of this site, and the same rules hold for them')
  })
})

describe('a server only a script names', () => {
  const script = 'fetch("https://api.example.com/v1/x"); new WebSocket("wss://live.example.com/ws"); const ns = "http://www.w3.org/2000/svg"; fetch(`https://${host}/x`)'

  it('is one hint when the manifest declares no net at all, listing the https servers the scripts name and no WebSocket', () => {
    const expected = [hint('app.js', words.reachScriptHosts(['api.example.com'], 0))]
    expect(reach({ 'app.js': script })).toEqual(expected)
    expect(reach({ 'app.js': script }, {})).toEqual(expected)
    expect(reach({ 'lib/app.mjs': script, 'index.html': page('<p>https://nothing.example.com</p>') })).toEqual([hint('lib/app.mjs', words.reachScriptHosts(['api.example.com'], 0))])
  })

  it('is quiet when the manifest declares a net, whatever it holds, or the scripts name no server', () => {
    expect(reach({ 'app.js': script }, connect('api.example.com:443'))).toEqual([])
    expect(reach({ 'app.js': script }, { net: { tcp: { connect: ['*:*'] } } })).toEqual([])
    expect(reach({ 'app.js': 'fetch("/x"); const a = "http://www.w3.org/2000/svg"' })).toEqual([])
  })

  it('lists at most five, then how many more', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name) => `"https://${name}.example.com"`).join(';')
    expect(reach({ 'app.js': many })).toEqual([hint('app.js', words.reachScriptHosts(['a.example.com', 'b.example.com', 'c.example.com', 'd.example.com', 'e.example.com'], 2))])
  })

  it('names each server once, however many files and times it appears', () => {
    expect(reach({ 'a.js': '"https://x.example.com/1" "https://X.example.com/2"', 'b.js': '"https://x.example.com/3" "https://y.example.com"' })).toEqual([hint('a.js', words.reachScriptHosts(['x.example.com', 'y.example.com'], 0))])
  })

  it('does not count an address written as a link: the value of an href property or attribute, in any way a script writes one', () => {
    const links = [
      'a("a",{href:"https://one.example.com/",target:"_blank"})',
      'a({ "href": \'https://two.example.com\' })',
      'link.href = "https://three.example.com/x"',
      'e.setAttribute("href","https://four.example.com")',
      '["target","_blank","href","https://five.example.com/y","rel","noopener"]',
      'h(`<a href="https://six.example.com/">six</a>`)',
      'h("<a href=\\"https://seven.example.com/\\">seven</a>")',
      "h('<a class=\"x\" href=\"https://eight.example.com/\">eight</a>')",
      '{title:"Docs",link:"https://nine.example.com/docs"}',
      'self.__next_f.push([1,"0:[[\\"$\\",\\"a\\",null,{\\"href\\":\\"https://ten.example.com/templates?x=1\\u0026y=2\\",\\"target\\":\\"_blank\\"}]]\\n"])'
    ]
    for (const link of links) expect(reach({ 'app.js': link }), link).toEqual([])
  })

  it('counts an address that is the value of a property that is not a link, and one that only looks like one', () => {
    for (const text of ['x({href:"https://a.example.com/",api:"https://b.example.com"})', 'x({ src: "https://b.example.com" })', 'x(href, "https://b.example.com")', 'x({ ref: "https://b.example.com" })', 'x({ hrefs: "https://b.example.com" })']) {
      expect(scriptServers(text), text).toContain('b.example.com')
    }
    expect(scriptServers('x({href:"https://a.example.com/",api:"https://b.example.com"})')).toEqual(['b.example.com'])
  })

  it('does not count an address in the middle of a string, and counts one that starts it, whatever quote the string is written in', () => {
    const middle = ['"see https://docs.example.com/guide for more"', "'visit: https://help.example.com'", 'throw new Error(`failed\nhttps://svelte.example.net/e/x`)', '"Read https://r.example.org/errors/"', '"x=https://q.example.com"']
    for (const text of middle) expect(reach({ 'app.js': text }), text).toEqual([])
    for (const text of ['fetch("https://api.example.com/x")', "get('https://api.example.com')", 'get(`https://api.example.com/${id}`)', 'const API = "https://api.example.com"', 'cfg = { url:"https://api.example.com/v1" }', 'a("https://api.example.com"+path)']) {
      expect(reach({ 'app.js': text }), text).toEqual([hint('app.js', words.reachScriptHosts(['api.example.com'], 0))])
    }
  })

  it('does not count an address a known library writes at the start of a string of its messages, and counts the same host anywhere else', () => {
    expect(scriptServers('const url = "https://react.dev/errors/" + code; throw Error(`https://svelte.dev/e/effect_orphan`); const o = "https://a.invalid"')).toEqual([])
    expect(scriptServers('fetch("https://react.dev/api/x"); fetch("https://svelte.dev/blog.json"); fetch("https://a.invalid.example.com/x")')).toEqual(['react.dev', 'svelte.dev', 'a.invalid.example.com'])
  })

  it('is worded as what Orivon refuses', () => {
    expect(words.reachScriptHosts(['a.example.com', 'b.example.com'], 0)).toBe('scripts of this site hold addresses at the start of a string (a.example.com, b.example.com) and the manifest declares no net: Orivon refuses a fetch to a server the manifest does not declare, so declare each server the site fetches from in capabilities.net.https.connect; a host the site never fetches from needs nothing')
    expect(words.reachScriptHosts(['a.example.com'], 3)).toBe('scripts of this site hold addresses at the start of a string (a.example.com, and 3 more) and the manifest declares no net: Orivon refuses a fetch to a server the manifest does not declare, so declare each server the site fetches from in capabilities.net.https.connect; a host the site never fetches from needs nothing')
  })
})

describe('a site with none of it', () => {
  it('is left alone', () => {
    const files = { 'index.html': page('<img src="./a.png"><script type="module" src="./app.js"></script><link rel="stylesheet" href="app.css">'), 'app.js': 'export const a = 1', 'app.css': 'a { color: red }', 'a.png': 'x' }
    expect(reach(files)).toEqual([])
    expect(reach({})).toEqual([])
  })
})

describe('check', () => {
  it('prints what it finds of a site as a warning, a hint or a count, and still exits 0', async () => {
    const root = project({ 'index.html': page('<img src="/a.png">'), 'about/index.html': page(''), '_redirects': '/a /b 301' }, BASE_MANIFEST)
    const ran = await run(root, {}, 'check')
    expect(ran.code).toBe(0)
    expect(ran.out).toContain(`warning index.html: ${words.reachRootAddresses(1, '/a.png', 7)}`)
    expect(ran.out).toContain(`warning about/index.html: ${words.reachPages(1, ['about/index.html'])}`)
    expect(ran.out).toContain(`hint _redirects: ${words.reachOtherHost(['_redirects'])}`)
  })

  it('says the same of a project that declares an integration, which the manifest\'s own checks leave as they were', async () => {
    const root = temporary()
    cpSync(`${FIXTURES}good`, root, { recursive: true })
    writeFileSync(`${root}/site/extra.html`, page('<img src="/a.png">'))
    const ran = await run(root, {}, 'check', '--config', 'orivon-sdk.json')
    expect(ran.out).toContain(`warning extra.html: ${words.reachRootAddresses(1, '/a.png', 7)}`)
    expect(ran.out.filter((line) => line.startsWith('problem'))).toEqual([])
  })
})
