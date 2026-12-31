// What a built site does in some places only: addresses that leave the folder, pages in folders, files only another host reads,
// source maps, and servers the manifest does not declare. Every expectation names the file, the level and the line.
import { cpSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { reachRules } from '../src/rules/reach.ts'
import { scriptServers } from '../src/rules/reach-net.ts'
import type { CompatEntry } from '../src/compat.ts'
import type { ProjectSettings } from '../src/project.ts'
import { hint, warning } from '../src/findings.ts'
import type { Finding } from '../src/findings.ts'
import { MANIFEST_PATH, diskSite } from '../src/site.ts'
import type { Site } from '../src/site.ts'
import * as words from '../src/words.ts'
import { MAX_ASSET_BYTES } from '../src/synced/bundle-hash.ts'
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

function over (site: Site, capabilities?: Record<string, unknown>, target: CompatEntry = REAL, config: ProjectSettings = CONFIG): Finding[] {
  const manifest = capabilities === undefined ? { ...MANIFEST } : { ...MANIFEST, capabilities }
  return reachRules({ manifest, site, config, target, entries: TABLE, definedHere: new Set<string>() })
}

const reach = (files: Record<string, string | Buffer>, capabilities?: Record<string, unknown>, target?: CompatEntry): Finding[] => over(memorySite(files), capabilities, target)
const connect = (...patterns: unknown[]): Record<string, unknown> => ({ net: { https: { connect: patterns } } })
const page = (body: string): string => `<!doctype html>\n<html>\n<head>\n<title>t</title>\n</head>\n<body>\n${body}\n</body>\n</html>\n`

describe('addresses from the root', () => {
  it('are one hint for the whole site, with the first address, its file and its line, over every attribute a browser loads from', () => {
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
    expect(reach({ 'index.html': text, 'css/app.css': '', 'js/app.js': '' })).toEqual([hint('index.html', words.reachFromRoot('/favicon.svg', 4))])
  })

  it.each([
    ['<img src="/x.png">', '/x.png'],
    ['<img srcset="/x.png 1x, /y.png 2x">', '/x.png'],
    ['<img srcset="x.png 1x,/y.png 2x">', '/y.png'],
    ['<img src="/x.png" srcset="/x.png 1x, /y.png 2x">', '/x.png'],
    ['<video><source src="/x.mp4"></video>', '/x.mp4'],
    ['<link rel="preload" as="font" href="/f.woff2">', '/f.woff2'],
    ['<iframe src="/frame.html"></iframe>', '/frame.html'],
    ['<link rel="canonical" href="/here">', ''],
    ['<a href="/">home</a>', ''],
    ['<a href="  /spaced">home</a>', ''],
    ['<form action="/send"></form>', ''],
    ['<img src="//host/x.png">', ''],
    ['<img src="data:image/png;base64,AAAA">', ''],
    ['<img src="x.png">', ''],
    ['<img src="">', ''],
    ['<div data-src="/x.png"></div>', ''],
    ['<template><a href="/x">inert</a></template>', ''],
    ['<!-- <a href="/x">commented</a> -->', '']
  ])('reads %s as a first address of %j', (body, first) => {
    expect(reach({ 'index.html': page(body) })).toEqual(first === '' ? [] : [hint('index.html', words.reachFromRoot(first, 7))])
  })

  it('does not count a link of the page: its own links are its routes, and no file they name is loaded', () => {
    expect(reach({ 'index.html': page('<a href="/about">About</a><a href="/inbox/42">Inbox</a><form action="/send"></form><link rel="canonical" href="/">') })).toEqual([])
    expect(reach({ 'index.html': page('<a href="/about">About</a>\n<img src="/a.png">') })).toEqual([hint('index.html', words.reachFromRoot('/a.png', 8))])
  })

  it('is said once for the page when the page writes <base href="/">, in place of every address', () => {
    const text = page('<base href="/"><img src="/a.png"><script src="/b.js"></script>')
    expect(reach({ 'index.html': text, 'b.js': '' })).toEqual([hint('index.html', words.reachFromRootBase('/', 7))])
    expect(reach({ 'index.html': page('<base href="/docs/"><img src="x.png">') })).toEqual([hint('index.html', words.reachFromRootBase('/docs/', 7))])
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
    expect(reach({ 'css/app.css': css })).toEqual([hint('css/app.css', words.reachFromRoot('/base.css', 1))])
  })

  it('is read in a <style> element and a style attribute of a page, at their lines', () => {
    const text = page('<style>\n@font-face { src: url(/f.woff2) }\n</style>\n<div style="background: url(/b.png)"></div>')
    expect(reach({ 'index.html': text })).toEqual([hint('index.html', words.reachFromRoot('/f.woff2', 8))])
  })

  it('is one hint for the site however many files write one, from the first file that does, in the order of the files', () => {
    expect(reach({ 'a.html': page('<img src="/x.png">'), 'b.html': page('<img src="x.png">'), 'c.css': 'a { background: url(/y.png) }' })).toEqual([hint('a.html', words.reachFromRoot('/x.png', 7))])
    expect(reach({ 'a.html': page('<img src="x.png">'), 'b.html': page('<img src="/b.png">'), 'c.css': 'a { background: url(/y.png) }' })).toEqual([hint('b.html', words.reachFromRoot('/b.png', 7))])
    expect(reach({ 'a.html': page('<img src="/a.png"><img src="/s.png">'), 'b.html': page('<img src="/s.png">'), 'c.html': page('<img src="/s.png"><img src="/c.png">') })).toEqual([hint('a.html', words.reachFromRoot('/a.png', 7))])
  })

  it('names a <base href="/"> as the first when its page is the first file with one', () => {
    expect(reach({ 'a.html': page('<img src="x.png">'), 'b.html': page('<base href="/"><img src="/x.png">'), 'c.html': page('<img src="/x.png">') })).toEqual([hint('b.html', words.reachFromRootBase('/', 7))])
  })

  it('leaves a page and a style sheet in a folder the bundle does not hold alone', () => {
    expect(reach({ '.hidden/index.html': page('<img src="/x.png">'), '.git/a.css': 'a{background:url(/x.png)}' })).toEqual([])
  })

  it('is never a warning: a site at the root of an address is how Orivon serves it', () => {
    for (const files of [{ 'index.html': page('<img src="/a.png">') }, { 'index.html': page('<base href="/">') }, { 'a.css': 'a{background:url(/a.png)}' }]) {
      expect(reach(files).map((finding) => finding.level)).toEqual(['hint'])
    }
  })

  it('words it so that a reader knows where the site opens and where it does not', () => {
    expect(words.reachFromRoot('/a.png', 7)).toBe('this site writes its addresses from the root, the first, "/a.png", on line 7: the site opens at the root of an address, as it does in Orivon, under a name and at a subdomain gateway, and not under a path such as a gateway\'s /ipfs/<cid>/ (section Opening under a path of docs/site-frameworks.md of the SDK says what opening it there takes)')
  })
})

describe('an entry page whose own files are named by relative addresses', () => {
  const BUILD: ProjectSettings = { ...CONFIG, build: { command: 'vite build', output: 'dist' } }
  const entry = (...more: string[]): string => `<!doctype html>\n<html>\n<head>\n<script type="module" src="./assets/app.js"></script>\n<link rel="stylesheet" href="assets/app.css">\n${more.join('\n')}\n</head>\n<body></body>\n</html>\n`
  const built = (files: Record<string, string>, config: ProjectSettings = BUILD): Finding[] => reachRules({ manifest: { ...MANIFEST }, site: memorySite({ 'assets/app.js': '', 'assets/app.css': '', ...files }), config, target: REAL, entries: TABLE, definedHere: new Set<string>() })

  it('is one hint in a project with a build: the first relative address of a script or a style sheet, with its line, and where the docs say why', () => {
    expect(built({ 'index.html': entry() })).toEqual([hint('index.html', words.reachEntryRelative('./assets/app.js', 4))])
    expect(built({ 'index.html': entry().replace('./assets/app.js', 'assets/app.js') })).toEqual([hint('index.html', words.reachEntryRelative('assets/app.js', 4))])
  })

  it('takes a style sheet or a module preload of the entry page for its own file as well, and names the first one written', () => {
    const page2 = '<!doctype html>\n<html>\n<head>\n<link rel="stylesheet" href="./a.css">\n<link rel="modulepreload" href="./a.js">\n</head>\n<body></body>\n</html>\n'
    expect(built({ 'index.html': page2, 'a.css': '', 'a.js': '' })).toEqual([hint('index.html', words.reachEntryRelative('./a.css', 4))])
    expect(built({ 'index.html': page2.replace('rel="stylesheet" href="./a.css"', 'rel="icon" href="./i.png"'), 'a.js': '' })).toEqual([hint('index.html', words.reachEntryRelative('./a.js', 5))])
  })

  it('is said for the entry page only: a page in a folder, a second page and a page that is not at the root are left to the rules of pages', () => {
    expect(built({ 'index.html': entry().replaceAll('./assets', '/assets').replace('assets/app.css', '/assets/app.css'), 'about.html': entry() })).toEqual([hint('index.html', words.reachFromRoot('/assets/app.js', 4))])
    expect(built({ 'index.html': '<!doctype html>\n<html><head></head><body></body></html>\n', 'docs/index.html': entry(), 'assets/app.js': '', 'docs/assets/app.js': '', 'docs/assets/app.css': '' }).filter((finding) => finding.what.startsWith('the entry page'))).toEqual([])
  })

  it('is quiet in a project with no build, and for an entry page whose files are written from the root or have none', () => {
    expect(built({ 'index.html': entry() }, CONFIG)).toEqual([])
    expect(built({ 'index.html': entry().replaceAll('./assets', '/assets').replace('assets/app.css', '/assets/app.css') }).map((finding) => finding.what)).toEqual([words.reachFromRoot('/assets/app.js', 4)])
    expect(built({ 'index.html': page('<img src="./a.png"><a href="about.html">about</a>') })).toEqual([])
  })

  it('does not take the visitor page\'s files for the page\'s own, which build writes beside the page', () => {
    const tags = '<script src="orivon-gate/core.js"></script><script src="orivon-gate/gate.js"></script>'
    expect(built({ 'index.html': page(tags), 'orivon-gate/core.js': '', 'orivon-gate/gate.js': '' })).toEqual([hint('index.html', words.reachEntryNothingTells)])
    expect(built({ 'index.html': entry(tags), 'orivon-gate/core.js': '', 'orivon-gate/gate.js': '' })).toEqual([hint('index.html', words.reachEntryRelative('./assets/app.js', 4))])
  })

  it('does not take for the page\'s own the file build wrote to hold its inline scripts, which it names beside the page', () => {
    const moved = '<script src="./inline.0123456789ab.js"></script>'
    const files = { 'inline.0123456789ab.js': '' }
    expect(built({ 'index.html': page(moved), ...files })).toEqual([hint('index.html', words.reachEntryNothingTells)])
    expect(built({ 'index.html': entry(moved), ...files })).toEqual([hint('index.html', words.reachEntryRelative('./assets/app.js', 4))])
    const named = '<script src="./inline.js"></script><script src="./a.inline.js"></script>'
    expect(built({ 'index.html': page(named), 'inline.js': '', 'a.inline.js': '' })).toEqual([hint('index.html', words.reachEntryRelative('./inline.js', 7))])
  })

  it('does not take for the page\'s own the early file build wrote for the handlers of the events a page\'s elements fire while it is read', () => {
    const early = '<script src="./index.early.0123456789ab.js"></script>'
    const files = { 'index.early.0123456789ab.js': '' }
    expect(built({ 'index.html': page(early), ...files })).toEqual([hint('index.html', words.reachEntryNothingTells)])
    expect(built({ 'index.html': entry(early), ...files })).toEqual([hint('index.html', words.reachEntryRelative('./assets/app.js', 4))])
  })

  it('does not say it for a page whose <base href> starts at the root before its own files, which reads every relative address after it from there, and says the root hint instead', () => {
    expect(built({ 'index.html': entry().replace('<head>\n', '<head>\n<base href="/">\n') })).toEqual([hint('index.html', words.reachFromRootBase('/', 4))])
    expect(built({ 'index.html': entry('<base href="/">') })).toEqual([hint('index.html', words.reachFromRootBase('/', 6)), hint('index.html', words.reachEntryRelative('./assets/app.js', 4))])
    expect(built({ 'index.html': entry().replace('<head>\n', '<head>\n<base href="https://cdn.example.com/">\n') })).toEqual([])
    expect(built({ 'index.html': entry('<base href="https://cdn.example.com/">') })).toEqual([hint('index.html', words.reachEntryRelative('./assets/app.js', 4))])
    expect(built({ 'index.html': entry('<base href="./">') })).toEqual([hint('index.html', words.reachEntryRelative('./assets/app.js', 4))])
  })

  it('is said as a hint after the hint of the addresses from the root, when a page holds both', () => {
    expect(built({ 'index.html': entry('<link rel="icon" href="/favicon.svg">') })).toEqual([
      hint('index.html', words.reachFromRoot('/favicon.svg', 6)),
      hint('index.html', words.reachEntryRelative('./assets/app.js', 4))
    ])
  })
})

describe('the trees the frameworks write, as committed', () => {
  const tree = (name: string): Site => diskSite(`${FIXTURES}site-outputs/${name}`)

  it('say nothing of a Vite build, whose addresses are relative, and of the trees that name none', () => {
    for (const name of ['vite', 'handlers', 'import-map', 'inline-module', 'meta-policy']) expect(over(tree(name)), name).toEqual([])
  })

  it('tell of a Next export: one hint for the addresses from the root, and its pages in folders', () => {
    expect(over(tree('next-export'))).toEqual([
      hint('about/index.html', words.reachFromRoot('/_next/static/css/app.css', 1)),
      warning('about/index.html', words.reachPages(2, ['about/index.html', 'docs/guide/index.html']))
    ])
  })

  it('tell of a <base href="/"> once for the site, from the first page', () => {
    expect(over(tree('base-root'))).toEqual([hint('docs/page.html', words.reachFromRootBase('/', 4))])
  })

  it('tell of a Vite build in a project with a build as an entry page whose files are relative', () => {
    expect(over(tree('vite'), undefined, REAL, { ...CONFIG, build: { command: 'vite build', output: 'dist' } })).toEqual([hint('index.html', words.reachEntryRelative('./assets/index-Bf3k2a.js', 8))])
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

  it('leaves the entry page out, in its count and its list: Orivon moves the root to it, and it is no page that waits for a folder to be asked', () => {
    const entryIn = (entry: string, files: Record<string, string>): Finding[] => reachRules({ manifest: { ...MANIFEST, entry }, site: memorySite(files), config: CONFIG, target: REAL, entries: TABLE, definedHere: new Set<string>() })
    expect(entryIn('app/index.html', { 'app/index.html': page('') })).toEqual([])
    const files = { 'app/index.html': page(''), 'about/index.html': page(''), 'docs/index.html': page('') }
    expect(entryIn('app/index.html', files)).toEqual([warning('about/index.html', words.reachPages(2, ['about/index.html', 'docs/index.html']))])
    expect(entryIn('index.html', { ...files, 'index.html': page('') })).toEqual([warning('about/index.html', words.reachPages(3, ['about/index.html', 'app/index.html', 'docs/index.html']))])
  })

  it('reuses the sentence init says of it', () => {
    expect(words.reachPages(1, ['about/index.html'])).toBe(`1 page stands in a folder (about/index.html): ${words.MULTI_PAGE}`)
    expect(words.reachPages(5, ['a/index.html', 'b/index.html', 'c/index.html'])).toBe(`5 pages stand in folders (a/index.html, b/index.html, c/index.html, and 2 more): ${words.MULTI_PAGE}`)
  })

  it('says what the synced decision does for a folder and that no release does it yet, never that a folder is not answered with its own index.html', () => {
    const said = words.reachPages(1, ['about/index.html'])
    expect(said).toContain('answers a folder of an installed site with its own index.html (/about/ answers about/index.html, and /about moves to /about/)')
    expect(said).toContain('which no release of Orivon does yet: a release answers an address with no file extension with the entry page')
    expect(said).not.toContain('never with about/index.html')
  })
})

describe('files only another host reads', () => {
  it('are one hint listing those at the root of the site, in the order the SDK knows them, and _redirects has a hint of its own', () => {
    const files = { '_redirects': '/a /b 301', 'netlify.toml': '', 'CNAME': 'example.com', '.htaccess': '', 'docs/_headers': '', 'index.html': page('') }
    expect(reach(files)).toEqual([hint('_redirects', words.reachRedirects), hint('netlify.toml', words.reachOtherHost(['netlify.toml', '.htaccess', 'CNAME']))])
  })

  it.each(['_headers', 'netlify.toml', 'vercel.json', '.htaccess', 'firebase.json', 'staticwebapp.config.json', '_routes.json', 'CNAME', '.nojekyll'])('knows %s', (name) => {
    expect(reach({ [name]: '' })).toEqual([hint(name, words.reachOtherHost([name]))])
  })

  it('says of _redirects that Orivon does not read it and a gateway that serves the site at a subdomain or a name does, and nothing of the other files', () => {
    expect(reach({ '_redirects': '/* /index.html 200' })).toEqual([hint('_redirects', words.reachRedirects)])
    expect(words.reachRedirects).toContain('is not read by Orivon')
    expect(words.reachRedirects).toContain('a subdomain or a name')
    expect(words.reachRedirects).not.toContain('nothing in Orivon or on IPFS reads')
    expect(words.reachOtherHost(['_redirects'])).toBe('_redirects is written for another host: nothing in Orivon or on IPFS reads it, so a redirect, a header or a rewrite written there does not happen')
  })

  it('are quiet when none is at the root', () => {
    expect(reach({ 'docs/_redirects': '', 'cname': '', 'index.html': page('') })).toEqual([])
  })

  it('are worded as what nothing reads', () => {
    expect(words.reachOtherHost(['netlify.toml'])).toBe('netlify.toml is written for another host: nothing in Orivon or on IPFS reads it, so a redirect, a header or a rewrite written there does not happen')
    expect(words.reachOtherHost(['netlify.toml', 'CNAME'])).toBe('netlify.toml, CNAME are written for another host: nothing in Orivon or on IPFS reads them, so a redirect, a header or a rewrite written there does not happen')
  })
})

describe('compressed twins', () => {
  it('are one hint with the count, for a .gz or .br copy that stands beside its file', () => {
    const files = { 'app.js': 'x', 'app.js.gz': 'x', 'app.js.br': 'x', 'css/a.css': 'x', 'css/a.css.br': 'x', 'lone.js.gz': 'x', 'notes.gz': 'x' }
    expect(reach(files)).toEqual([hint('app.js.br', words.reachTwins(3, 'app.js.br'))])
  })

  it('are quiet for an archive that has no file beside it', () => {
    expect(reach({ 'data.json.gz': 'x', 'index.html': page('') })).toEqual([])
    // The copy of a program written for Linux is asked for by name.
    expect(reach({ 'orivon-linux/app.wasm': 'x', 'orivon-linux/app.wasm.gz': 'x', 'index.html': page('') })).toEqual([])
  })

  it('are worded as what nothing serves', () => {
    expect(words.reachTwins(1, 'app.js.gz')).toBe('1 file is a .gz or .br copy of a file beside it (the first, app.js.gz): nothing serves it, and it counts toward the bundle\'s size')
    expect(words.reachTwins(3, 'app.js.gz')).toBe('3 files are a .gz or .br copy of a file beside them (the first, app.js.gz): nothing serves them, and they count toward the bundle\'s size')
  })
})

describe('source maps', () => {
  const bytes = (length: number): Buffer => Buffer.alloc(length, 97)

  it('are a hint, with the bytes and the most one file holds, when they are more than a quarter of it', () => {
    expect(reach({ 'app.js': bytes(100), 'app.js.map': bytes(100) })).toEqual([hint(MANIFEST_PATH, words.reachSourceMaps(100, 200, MAX_ASSET_BYTES))])
  })

  it('are quiet at exactly a quarter, and below', () => {
    expect(reach({ 'app.js': bytes(75), 'app.js.map': bytes(25) })).toEqual([])
    expect(reach({ 'app.js': bytes(100), 'app.js.map': bytes(10) })).toEqual([])
  })

  it('count the maps of every folder, and leave out what the bundle leaves out', () => {
    const files = { 'a.js': bytes(10), 'x/b.css.map': bytes(5), 'y/c.js.map': bytes(5), '.hidden/big.bin': bytes(1000), '.well-known/orivon-ddoc.json': bytes(1000) }
    expect(reach(files)).toEqual([hint(MANIFEST_PATH, words.reachSourceMaps(10, 20, MAX_ASSET_BYTES))])
  })

  it('are worded with the most one file holds in the unit a person reads', () => {
    expect(words.reachSourceMaps(100, 200, 64 * 1024 * 1024)).toBe('source maps (.map files) are 100 of the 200 bytes of this bundle, more than a quarter: every visitor who installs the site downloads them, and one file may hold 64 MiB at most')
  })
})

describe('a large site', () => {
  const part = Buffer.alloc(64 * 1024 * 1024)
  const parts = (count: number): Record<string, Buffer> => Object.fromEntries(Array.from({ length: count }, (_, at) => [`part-${String(at)}.bin`, part]))

  it('is a hint past the 512 MiB an Orivon before 0.2.1 holds, and quiet at exactly that', () => {
    expect(reach(parts(8))).toEqual([])
    expect(reach({ ...parts(8), 'one.bin': Buffer.alloc(1) })).toEqual([hint(MANIFEST_PATH, words.reachLargeSite(512 * 1024 * 1024 + 1, 512 * 1024 * 1024))])
  })

  it('is worded with its size in whole MiB and what each Orivon does with it', () => {
    expect(words.reachLargeSite(512 * 1024 * 1024 + 1, 512 * 1024 * 1024)).toBe('this site holds 513 MiB: Orivon 0.2.1 and later install a site of any size the visitor\'s disk has room for, and an Orivon before 0.2.1 refuses one over 512 MiB')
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

  it('is quiet when a sub-domain wildcard declares it, for every name under the domain and not the domain itself', () => {
    const files = { 'index.html': page('<img src="https://rr3---sn-abc.example.com/a.png">\n<img src="https://a.b.example.com:8443/b.png">') }
    expect(reach(files, connect('*.example.com:443', '*.example.com:8000-8999'))).toEqual([])
    expect(reach({ 'index.html': page('<img src="https://example.com/a.png">') }, connect('*.example.com:*'))).toEqual([warning('index.html', words.reachUndeclaredServer('example.com:443', 7))])
  })

  it('is a warning for a server on a reserved port that a * host, a * port or a range declares, since the browser keeps it closed to them, and none for a pattern that writes the port as one number', () => {
    const files = { 'index.html': page('<img src="https://chat.example.com:6697/logo.png">') }
    const expected = [warning('index.html', words.reachUndeclaredServer('chat.example.com:6697', 7))]
    for (const pattern of ['*:*', '*:6660-6699', '*.example.com:*', 'chat.example.com:*', 'chat.example.com:6000-7000']) expect(reach(files, connect(pattern)), pattern).toEqual(expected)
    for (const pattern of ['*:6697', '*:6697-6697', '*.example.com:6697', 'chat.example.com:6697']) expect(reach(files, connect(pattern)), pattern).toEqual([])
    expect(reach(files, connect('chat.example.com:6697', '*:*')), 'one pattern names the port and another the host').toEqual([])
    expect(reach(files, connect('other.example.com:6697', '*:*')), 'the pattern that names the port is for another host').toEqual(expected)
    expect(reach({ 'index.html': page('<img src="https://chat.example.com/logo.png">') }, connect('*:*')), 'a port that is not reserved is covered by a wildcard').toEqual([])
  })

  it('reserves no port for an Orivon synced before the list was recorded', () => {
    const older = structuredClone(REAL)
    delete older.reservedPorts
    expect(reach({ 'index.html': page('<img src="https://chat.example.com:6697/logo.png">') }, connect('*:*'), older)).toEqual([])
  })

  it('is a warning when a wildcard the manifest may not write is all it declares: it names nothing', () => {
    const files = { 'index.html': page('<img src="https://shop.co.uk/a.png">') }
    expect(reach(files, connect('*.co.uk:443'))).toEqual([warning('index.html', words.reachUndeclaredServer('shop.co.uk:443', 7))])
  })

  it('is a warning when what the manifest declares does not name it: another port, a host that writes * wrongly, a mistake of type', () => {
    const files = { 'index.html': page('<img src="https://cdn.example.com:8443/a.png">') }
    const expected = [warning('index.html', words.reachUndeclaredServer('cdn.example.com:8443', 7))]
    expect(reach(files, connect('cdn.example.com:443'))).toEqual(expected)
    expect(reach(files, connect('*.example.com:443', 'cdn.*.com:*', '*cdn.example.com:*', 'example.com:8443', 'cdn.example.com', 7, null))).toEqual(expected)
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
    expect(ran.out).toContain(`hint index.html: ${words.reachFromRoot('/a.png', 7)}`)
    expect(ran.out.some((line) => line.startsWith('warning') && line.includes('begin with "/"'))).toBe(false)
    expect(ran.out).toContain(`warning about/index.html: ${words.reachPages(1, ['about/index.html'])}`)
    expect(ran.out).toContain(`hint _redirects: ${words.reachRedirects}`)
  })

  it('says the same of a project that declares an integration, which the manifest\'s own checks leave as they were', async () => {
    const root = temporary()
    cpSync(`${FIXTURES}good`, root, { recursive: true })
    writeFileSync(`${root}/site/extra.html`, page('<img src="/a.png">'))
    const ran = await run(root, {}, 'check', '--config', 'orivon.json')
    expect(ran.out).toContain(`hint extra.html: ${words.reachFromRoot('/a.png', 7)}`)
    expect(ran.out.filter((line) => line.startsWith('problem'))).toEqual([])
  })

  it('says one hint of a site\'s addresses from the root, none of its pages\' links, and no warning of the addresses', async () => {
    const rooted = project({ 'index.html': page('<a href="/about">About</a><img src="/a.png">'), 'about.html': page('<a href="/">home</a><img src="/b.png">') }, BASE_MANIFEST)
    const ran = await run(rooted, {}, 'check')
    expect(ran.code).toBe(0)
    expect(ran.out.filter((line) => line.includes('writes its addresses from the root'))).toEqual([`hint about.html: ${words.reachFromRoot('/b.png', 7)}`])
    expect(ran.out.filter((line) => line.startsWith('warning') && /from the root|begin with/.test(line))).toEqual([])
    const links = project({ 'index.html': page('<a href="/about">About</a>') }, BASE_MANIFEST)
    expect((await run(links, {}, 'check')).out.filter((line) => line.includes('from the root'))).toEqual([])
  })
})
