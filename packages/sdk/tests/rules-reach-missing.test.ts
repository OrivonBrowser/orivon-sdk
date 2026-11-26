// A page that loads a script or a style sheet from a file the site folder does not hold: what is found, what is left alone, and how
// much is said. Every expectation names the page, the level, the line, the address as written and the path it resolves to.
import { cpSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isBundled } from '../src/bundle/walk.ts'
import { warning } from '../src/findings.ts'
import type { Finding } from '../src/findings.ts'
import { reachRules } from '../src/rules/reach.ts'
import { missingFileFindings } from '../src/rules/reach-missing.ts'
import { diskSite } from '../src/site.ts'
import type { Site } from '../src/site.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'
import { CONFIG, FIXTURES, REAL, TABLE, memorySite } from './support.ts'

const MANIFEST = { orivonApiVersion: 0, id: 'com.example.site', name: 'Site', version: '1.0.0', entry: 'index.html' }

const missing = (site: Site): Finding[] => missingFileFindings(site, site.files().filter(isBundled))
const found = (files: Record<string, string>): Finding[] => missing(memorySite(files))
/** A page whose body starts on line 7. */
const page = (body: string, head = ''): string => `<!doctype html>\n<html>\n<head>${head}\n<title>t</title>\n</head>\n<body>\n${body}\n</body>\n</html>\n`
const script = (address: string): string => `<script src="${address}"></script>`
const sheet = (address: string): string => `<link rel="stylesheet" href="${address}">`
const lost = (file: string, line: number, address: string, path: string | undefined, use: 'script' | 'style sheet' = 'script'): Finding =>
  warning(file, words.reachMissingFile(line, address, path, use))

/** The committed Next export with every address of its pages written relative to the page, as `./_next/...`. */
function relativeNext (): Site {
  const root = temporary()
  cpSync(join(FIXTURES, 'site-outputs/next-export'), root, { recursive: true })
  for (const file of ['index.html', 'about/index.html', 'docs/guide/index.html']) {
    writeFileSync(join(root, file), readFileSync(join(root, file), 'utf8').replaceAll('"/_next/', '"./_next/'))
  }
  return diskSite(root)
}

describe('a page that refers to a file the site folder does not hold', () => {
  it('is named for each page of a Next export written with relative addresses, and not for the page at the root', () => {
    const site = relativeNext()
    const names = (file: string): Finding[] => [
      lost(file, 1, './_next/static/css/app.css', `${file.replace('index.html', '')}_next/static/css/app.css`, 'style sheet'),
      lost(file, 1, './_next/static/chunks/webpack.js', `${file.replace('index.html', '')}_next/static/chunks/webpack.js`),
      lost(file, 1, './_next/static/chunks/main.js', `${file.replace('index.html', '')}_next/static/chunks/main.js`),
      warning(file, words.pageMore(1))
    ]
    expect(missing(site)).toEqual([...names('about/index.html'), ...names('docs/guide/index.html')])
  })

  it('says nothing of the same export as it is written, with addresses that begin with a slash and every file there', () => {
    expect(missing(diskSite(`${FIXTURES}site-outputs/next-export`))).toEqual([])
  })

  it('is part of what reachRules says of a site', () => {
    const site = memorySite({ 'index.html': page(script('./gone.js')) })
    const all = reachRules({ manifest: MANIFEST, site, config: CONFIG, target: REAL, entries: TABLE, definedHere: new Set<string>() })
    expect(all).toEqual([lost('index.html', 7, './gone.js', 'gone.js')])
  })

  it('is said for each kind of address that loads code or style from the site, at its own line', () => {
    const text = page([
      script('./a.js'),
      '<script type="module" src="b.js"></script>',
      '<link rel="modulepreload" href="c.js">',
      sheet('d.css'),
      '<link rel="preload" as="style" href="e.css">',
      '<style>@import url(f.css);</style>'
    ].join('\n'))
    expect(found({ 'index.html': text })).toEqual([lost('index.html', 7, './a.js', 'a.js'), lost('index.html', 8, 'b.js', 'b.js'), lost('index.html', 9, 'c.js', 'c.js'), warning('index.html', words.pageMore(3))])
    expect(found({ 'index.html': page([sheet('d.css'), '<link rel="preload" as="style" href="e.css">', '<style>@import url(f.css);</style>'].join('\n')) })).toEqual([
      lost('index.html', 7, 'd.css', 'd.css', 'style sheet'),
      lost('index.html', 8, 'e.css', 'e.css', 'style sheet'),
      lost('index.html', 9, 'f.css', 'f.css', 'style sheet')
    ])
  })

  it('is said once for a file a page names twice, at the first line', () => {
    const text = page(['<link rel="preload" as="script" href="a.js">', script('a.js'), script('./a.js'), script('b.js')].join('\n'))
    expect(found({ 'index.html': text })).toEqual([lost('index.html', 7, 'a.js', 'a.js'), lost('index.html', 10, 'b.js', 'b.js')])
  })
})

describe('an address read as a browser reads it', () => {
  it('drops the query and the fragment, so a file that is there is found', () => {
    expect(found({ 'index.html': page(`${script('./app.js?v=3#top')}${sheet('s.css#x')}${sheet('t.css?a=1&b=2')}`), 'app.js': '', 's.css': '', 't.css': '' })).toEqual([])
    expect(found({ 'about/index.html': page(script('../app.js?v=3')), 'app.js': '' })).toEqual([])
    expect(found({ 'index.html': page(script('./gone.js?v=3#top')) })).toEqual([lost('index.html', 7, './gone.js?v=3#top', 'gone.js')])
  })

  it('decodes percent-escapes, so a name that has a space or a letter with an accent is found', () => {
    expect(found({ 'index.html': page(`${script('my%20app.js')}${script('%C3%A9.js')}${sheet('a%2Bb.css')}`), 'my app.js': '', 'é.js': '', 'a+b.css': '' })).toEqual([])
    expect(found({ 'index.html': page(script('my%20gone.js')) })).toEqual([lost('index.html', 7, 'my%20gone.js', 'my gone.js')])
  })

  it('reads a path that begins with a slash from the root of the site, whatever folder the page is in', () => {
    expect(found({ 'about/index.html': page(script('/lib/app.js')), 'lib/app.js': '' })).toEqual([])
    expect(found({ 'about/index.html': page(script('/lib/app.js')), 'about/lib/app.js': '' })).toEqual([lost('about/index.html', 7, '/lib/app.js', 'lib/app.js')])
  })

  it('reads a relative path from the folder of its page, with dots and doubled slashes taken out as a browser does', () => {
    const files = { 'docs/guide/index.html': page(`${script('./x/../a.js')}${script('../b.js')}${script('%2e%2e/%2e%2e/c.js')}${script('./d/./e.js')}`), 'docs/guide/a.js': '', 'docs/b.js': '', 'c.js': '', 'docs/guide/d/e.js': '' }
    expect(found(files)).toEqual([])
    expect(found({ 'about/index.html': page(script('../x/y.js')) })).toEqual([lost('about/index.html', 7, '../x/y.js', 'x/y.js')])
  })

  it('names a path above the root of the site as outside the site', () => {
    const outside = (file: string, line: number, address: string): Finding => lost(file, line, address, undefined)
    expect(found({ 'index.html': page(script('../x.js')) })).toEqual([outside('index.html', 7, '../x.js')])
    expect(found({ 'about/index.html': page(script('../../x.js')) })).toEqual([outside('about/index.html', 7, '../../x.js')])
    expect(found({ 'index.html': page(sheet('/../x.css')) })).toEqual([lost('index.html', 7, '/../x.css', undefined, 'style sheet')])
    expect(found({ 'about/index.html': page(script('../../x.js')), 'x.js': '' })).toEqual([outside('about/index.html', 7, '../../x.js')])
  })

  it('resolves against a <base href> that lies inside the site', () => {
    const text = page(script('app.js'), '\n<base href="sub/">')
    expect(found({ 'index.html': text, 'sub/app.js': '' })).toEqual([])
    expect(found({ 'index.html': text, 'app.js': '' })).toEqual([lost('index.html', 8, 'app.js', 'sub/app.js')])
    const deeper = page(script('app.js'), '\n<base href="../lib/">')
    expect(found({ 'about/index.html': deeper, 'lib/app.js': '' })).toEqual([])
    expect(found({ 'about/index.html': deeper, 'about/app.js': '' })).toEqual([lost('about/index.html', 8, 'app.js', 'lib/app.js')])
    expect(found({ 'about/index.html': page(script('app.js'), '\n<base href="/">'), 'app.js': '' })).toEqual([])
  })

  it('leaves a page whose <base> points outside the site to the rule that says so', () => {
    expect(found({ 'index.html': page(script('app.js'), '\n<base href="https://cdn.example.com/">') })).toEqual([])
  })
})

describe('what this rule leaves alone', () => {
  it('is an address on another host or with a scheme', () => {
    const body = [script('https://cdn.example.com/a.js'), script('//cdn.example.com/b.js'), sheet('http://cdn.example.com/c.css'), script('data:text/javascript,1'), script('blob:https://x/1'), script('/\\cdn.example.com/d.js')].join('\n')
    expect(found({ 'index.html': page(body) })).toEqual([])
  })

  it('is a link, a form, an image, a font, an icon, a frame or a media file, whether or not the file is there', () => {
    const body = [
      '<a href="/about">About</a>', '<a href="docs/guide/">Guide</a>', '<form action="/send"></form>', '<img src="gone.png" srcset="gone.png 1x, gone2.png 2x">',
      '<link rel="icon" href="gone.ico">', '<link rel="preload" as="font" href="gone.woff2">', '<link rel="prefetch" href="gone.js">', '<link rel="canonical" href="/">',
      '<video src="gone.mp4"></video>', '<iframe src="gone.html"></iframe>', '<div style="background: url(gone.png)"></div>'
    ].join('\n')
    expect(found({ 'index.html': page(body) })).toEqual([])
  })

  it('is an address that names the page itself or the root of the site, which is answered with the entry page', () => {
    const body = [script(''), script('#top'), script('?v=1'), script('/'), script('./')].join('\n')
    expect(found({ 'index.html': page(body) })).toEqual([])
  })

  it('is a file the page holds only inside a comment or a template', () => {
    expect(found({ 'index.html': page(`<!-- ${script('gone.js')} -->\n<template>${script('gone2.js')}</template>`) })).toEqual([])
  })

  it('is a style sheet or a script, whatever its name, that is there', () => {
    expect(found({ 'index.html': page(`${script('app')}${sheet('theme')}`), app: '', theme: '' })).toEqual([])
  })
})

describe('how much is said', () => {
  it('is three files of a page, then one line for the others of it', () => {
    const body = ['a', 'b', 'c', 'd', 'e'].map((name) => script(`${name}.js`)).join('\n')
    expect(found({ 'index.html': page(body) })).toEqual([
      lost('index.html', 7, 'a.js', 'a.js'), lost('index.html', 8, 'b.js', 'b.js'), lost('index.html', 9, 'c.js', 'c.js'), warning('index.html', words.pageMore(2))
    ])
  })

  it('is three pages, then one line for the others, however many there are', () => {
    const pages = Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((name) => [`${name}/index.html`, page(script('./x.js'))]))
    expect(found(pages)).toEqual([
      lost('a/index.html', 7, './x.js', 'a/x.js'), lost('b/index.html', 7, './x.js', 'b/x.js'), lost('c/index.html', 7, './x.js', 'c/x.js'), warning('.', words.reachMissingMorePages(2))
    ])
    const many = Object.fromEntries(Array.from({ length: 200 }, (_, index) => [`p${String(index).padStart(3, '0')}/index.html`, page(script('./x.js'))]))
    const said = found(many)
    expect(said).toHaveLength(4)
    expect(said.at(-1)).toEqual(warning('.', words.reachMissingMorePages(197)))
  })

  it('counts only the pages that name a file that is not there', () => {
    const pages = { 'a/index.html': page(script('./x.js')), 'b/index.html': page(script('../x.js')), 'c/index.html': page(script('./x.js')), 'd/index.html': page(script('./x.js')), 'x.js': '' }
    expect(found(pages)).toEqual([lost('a/index.html', 7, './x.js', 'a/x.js'), lost('c/index.html', 7, './x.js', 'c/x.js'), lost('d/index.html', 7, './x.js', 'd/x.js')])
  })

  it('is no more than a warning', () => {
    for (const finding of found({ 'index.html': page(script('gone.js')) })) expect(finding.level).toBe('warning')
  })

  it('reads only pages the bundle holds, and finds the files of the bundle only', () => {
    expect(found({ '.hidden/index.html': page(script('gone.js')) })).toEqual([])
    expect(found({ 'index.html': page(script('.hidden/x.js')), '.hidden/x.js': '' })).toEqual([lost('index.html', 7, '.hidden/x.js', '.hidden/x.js')])
  })

  it('says nothing of the other committed trees, whose every file is there', () => {
    const base = `${FIXTURES}site-outputs`
    for (const name of readdirSync(base).filter((entry) => statSync(join(base, entry)).isDirectory() && entry !== 'next-export')) expect(missing(diskSite(join(base, name))), name).toEqual([])
  })
})
