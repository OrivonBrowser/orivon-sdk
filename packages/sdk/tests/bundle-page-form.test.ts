// The two forms of the addresses `fitPage` writes of its own (the visitor page's two scripts and the link to the manifest): from the root of
// the address the site is served at, for a page whose own files are written that way, and relative to the page, for every other page.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { carriesVisitor, visitorOptions } from '../src/bundle/visitor.ts'
import { problem } from '../src/findings.ts'
import * as words from '../src/words.ts'

const OPTIONS = visitorOptions({ mode: 'page', address: 'mysite.eth' })
const ROOT_TAGS = '<script src="/orivon-gate/core.js"></script><script src="/orivon-gate/gate.js" data-address="mysite.eth"></script>'
const ROOT_LINK = '<link rel="orivon-manifest" href="/.well-known/orivon.json">'
const page = (head: string): string => `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>t</title>\n${head}\n</head>\n<body><div id="app"></div></body>\n</html>\n`

/** The tags and the link as a page at `path` with `head` is given them. */
function placed (head: string, path: string): { tags: string, link: string } {
  const text = fitPage(page(head), path, OPTIONS).text
  return { tags: /<script src="[^"]*core\.js"><\/script><script src="[^"]*gate\.js"[^>]*><\/script>/.exec(text)?.[0] ?? '', link: /<link rel="orivon-manifest"[^>]*>/.exec(text)?.[0] ?? '' }
}

describe('a page whose own scripts or style sheets are written from the root', () => {
  it.each([
    ['a module script', '<script type="module" crossorigin src="/assets/index-DGNrK5qb.js"></script>'],
    ['a classic script', '<script src="/app.js"></script>'],
    ['a style sheet', '<link rel="stylesheet" href="/assets/index.css">'],
    ['a module preload', '<link rel="modulepreload" href="/assets/chunk.js">'],
    ['a preload of a script', '<link rel="preload" as="script" href="/assets/a.js">'],
    ['a preload of a style sheet', '<link rel="preload" as="style" href="/assets/a.css">'],
    ['one such address among relative ones', '<script src="./a.js"></script><link rel="stylesheet" href="/b.css">'],
    ['an address that starts with blanks', '<script src="\n  /app.js"></script>'],
    ['relative addresses under a base at the root', '<base href="/"><script src="./app.js"></script>']
  ])('gets all three addresses from the root, whatever its own folder: %s', (_name, head) => {
    for (const path of ['index.html', 'inbox/index.html', 'docs/guide/deep/page.html']) expect(placed(head, path), path).toEqual({ tags: ROOT_TAGS, link: ROOT_LINK })
  })

  it('has the tags and the link at the same place a relative page has them, ahead of the first code and at the end of the head', () => {
    const text = fitPage(page('<script type="module" src="/a.js"></script>'), 'x/index.html', OPTIONS).text
    expect(text).toContain(`<title>t</title>\n${ROOT_TAGS}\n<script type="module" src="/a.js"></script>`)
    expect(text).toContain(`${ROOT_LINK}\n</head>`)
  })
})

describe('every other page', () => {
  it.each([
    ['relative script and style sheet', '<script src="./assets/app.js"></script><link rel="stylesheet" href="assets/app.css">'],
    ['relative addresses that climb', '<script src="../app.js"></script>'],
    ['no script and no style sheet', '<p>nothing to load</p>'],
    ['an icon and links that start at the root, which are not the page\'s own files', '<link rel="icon" href="/favicon.svg"><a href="/about">about</a><img src="/logo.png">'],
    ['scripts of another host', '<script src="https://cdn.example/a.js"></script><script src="//cdn.example/b.js"></script><script src="/\\cdn.example/c.js"></script>'],
    ['an inline script', '<script>go()</script>'],
    ['an inline import map', '<script type="importmap">{"imports":{}}</script>'],
    ['a script of another namespace', '<svg><script href="/a.js"></script></svg>'],
    ['a base that is a folder of its own', '<base href="./"><script src="./a.js"></script>']
  ])('gets them relative to its own folder, as it always did: %s', (_name, head) => {
    expect(placed(head, 'index.html')).toEqual({ tags: ROOT_TAGS.replaceAll('"/', '"'), link: ROOT_LINK.replace('"/', '"') })
    expect(placed(head, 'docs/guide/index.html')).toEqual({ tags: ROOT_TAGS.replaceAll('"/', '"../../'), link: ROOT_LINK.replace('"/', '"../../') })
  })

  it('resolves against a base that is not the root, as before: a base at a folder gets the climb from that folder', () => {
    expect(placed('<base href="/docs/"><script src="./a.js"></script>', 'docs/guide/page.html')).toEqual({ tags: ROOT_TAGS.replaceAll('"/', '"../'), link: ROOT_LINK.replace('"/', '"../') })
  })
})

describe('the form is a choice of the page, or of the caller', () => {
  const ROOT_PAGE = page('<script type="module" src="/assets/a.js"></script>')

  it('is the relative form where the caller asks for it, as the dev proxy does for a page it answers at the address of the file', () => {
    expect(fitPage(ROOT_PAGE, 'inbox/42', { form: 'relative' }).text).toContain('<link rel="orivon-manifest" href="../.well-known/orivon.json">')
    expect(fitPage(ROOT_PAGE, 'inbox/42').text).toContain(ROOT_LINK)
    const asked = fitPage(ROOT_PAGE, 'inbox/42', { form: 'root', aheadOfCode: (folder, form) => `<!--${folder}|${form}-->` }).text
    expect(asked).toContain('<!--inbox/|root-->')
    expect(fitPage(page('<p>x</p>'), 'inbox/42', { form: 'root' }).text).toContain(ROOT_LINK)
  })

  it('is given to the text placed ahead of the code as the second argument, with the folder as the first', () => {
    const seen: string[] = []
    const make = (folder: string, form: string): string => { seen.push(`${folder}|${form}`); return '<!--A-->' }
    fitPage(page('<script src="a.js"></script>'), 'docs/index.html', { aheadOfCode: make })
    fitPage(page('<script src="/a.js"></script>'), 'docs/index.html', { aheadOfCode: make })
    expect(seen).toEqual(['docs/|relative', 'docs/|root'])
  })
})

describe('a page made to carry the tags, in either form', () => {
  const PAGES: ReadonlyArray<readonly [string, string, string]> = [
    ['from the root', '<script type="module" src="/assets/a.js"></script><link rel="stylesheet" href="/assets/a.css">', 'inbox/index.html'],
    ['relative', '<script type="module" src="./assets/a.js"></script><link rel="stylesheet" href="./assets/a.css">', 'inbox/index.html'],
    ['relative, in a folder', '<script type="module" src="../assets/a.js"></script>', 'docs/guide/index.html'],
    ['with no script or style sheet', '<p>x</p>', 'about/index.html'],
    ['with only an inline script', '<script>go()</script>', 'index.html']
  ]

  it.each(PAGES)('is the same bytes when it is fitted again with no options, and when it is read for the visitor page: %s', (_name, head, path) => {
    const first = fitPage(page(head), path, OPTIONS)
    expect(first.findings.filter((found) => found.level === 'problem')).toEqual([])
    const again = fitPage(first.text, path)
    expect(again.text).toBe(first.text)
    expect(again.files).toEqual([])
    expect(carriesVisitor(first.text, path)).toBe(true)
    expect(carriesVisitor(page(head), path)).toBe(false)
  })

  it.each(PAGES)('is refused a second time, so the tags are never there twice: %s', (_name, head, path) => {
    const first = fitPage(page(head), path, OPTIONS)
    const second = fitPage(first.text, path, OPTIONS)
    const line = first.text.slice(0, first.text.indexOf('orivon-gate/gate.js')).split('\n').length
    expect(second.findings.filter((found) => found.level === 'problem')).toEqual([problem(path, words.pageVisitorTwice(line, 'orivon-gate/gate.js'))])
    expect(second.text).toBe(first.text)
  })

  it.each([
    ['/orivon-gate/gate.js', 'docs/index.html', true],
    ['orivon-gate/gate.js', 'index.html', true],
    ['../orivon-gate/gate.js', 'docs/index.html', true],
    ['orivon-gate/gate.js', 'docs/index.html', false]
  ])('finds the tags a developer wrote in either form by the file they lead to: %s from %s', (src, path, found) => {
    const text = `<head><title>t</title><script src="${src}"></script></head>`
    expect(fitPage(text, path, OPTIONS).findings.filter((one) => one.level === 'problem').length).toBe(found ? 1 : 0)
    expect(carriesVisitor(text, path)).toBe(found)
  })

  it.each([
    ['/.well-known/orivon.json', 'a/index.html', true],
    ['../.well-known/orivon.json', 'a/index.html', true],
    ['.well-known/orivon.json', 'index.html', true],
    ['.well-known/orivon.json', 'a/index.html', false]
  ])('takes a link to the manifest in either form for the link, by the file it leads to: %s from %s', (href, path, leads) => {
    const text = `<head><link rel="orivon-manifest" href="${href}"></head>`
    const fitted = fitPage(text, path)
    expect(fitted.text).toBe(text)
    expect(fitted.findings.map((found) => found.level)).toEqual(leads ? [] : ['warning'])
  })

  it('names the problem for a page that holds the tags in the root form, as it does for the relative form', () => {
    const text = `<head><title>t</title>${ROOT_TAGS}</head>`
    expect(fitPage(text, 'index.html', OPTIONS).findings).toEqual([problem('index.html', words.pageVisitorTwice(1, 'orivon-gate/gate.js'))])
  })
})
