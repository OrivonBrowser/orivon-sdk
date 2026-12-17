// The two forms of the addresses `fitPage` writes of its own (the visitor page's two scripts and the link to the manifest): from the root of
// the address the site is served at, for a page whose own scripts are all written that way (its style sheets where it has no script), and relative
// to the page, for every other page. `bundle-page-table.test.ts` holds the whole rule, row by row.
import { describe, expect, it } from 'vitest'
import { fitPage, isInlineFile } from '../src/bundle/page.ts'
import { beginsAtRoot, kindOfAddress } from '../src/bundle/page-head.ts'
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
    ['a script from the root and a relative style sheet', '<script src="/a.js"></script><link rel="stylesheet" href="./b.css">'],
    ['an address that starts with blanks', '<script src="\n  /app.js"></script>'],
    ['relative addresses under a base at the root', '<base href="/"><script src="./app.js"></script>']
  ])('gets all three addresses from the root, whatever its own folder: %s', (_name, head) => {
    for (const path of ['index.html', 'inbox/index.html', 'docs/guide/deep/page.html']) expect(placed(head, path), path).toEqual({ tags: ROOT_TAGS, link: ROOT_LINK })
  })

  it('has the tags and the link at the same place a relative page has them, the link just ahead of the tags, ahead of the first code', () => {
    const text = fitPage(page('<script type="module" src="/a.js"></script>'), 'x/index.html', OPTIONS).text
    expect(text).toContain(`<title>t</title>\n${ROOT_LINK}\n${ROOT_TAGS}\n<script type="module" src="/a.js"></script>`)
    expect(text.split('orivon-manifest')).toHaveLength(2)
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
    ['a base that is a folder of its own', '<base href="./"><script src="./a.js"></script>'],
    ['a relative script and a style sheet from the root, which decides nothing beside a script', '<script src="./a.js"></script><link rel="stylesheet" href="/b.css">']
  ])('gets them relative to its own folder, as it always did: %s', (_name, head) => {
    expect(placed(head, 'index.html')).toEqual({ tags: ROOT_TAGS.replaceAll('"/', '"'), link: ROOT_LINK.replace('"/', '"') })
    expect(placed(head, 'docs/guide/index.html')).toEqual({ tags: ROOT_TAGS.replaceAll('"/', '"../../'), link: ROOT_LINK.replace('"/', '"../../') })
  })

  it('resolves against a base that does not begin with a slash: a base at a folder gets the climb from that folder', () => {
    expect(placed('<base href="../"><script src="./a.js"></script>', 'docs/guide/page.html')).toEqual({ tags: ROOT_TAGS.replaceAll('"/', '"../'), link: ROOT_LINK.replace('"/', '"../') })
  })

  it('gets the root form under a base that begins with a slash and stays in the site, as under <base href="/">: a relative address after it is read from the root', () => {
    expect(placed('<base href="/docs/"><script src="./a.js"></script>', 'docs/guide/page.html')).toEqual({ tags: ROOT_TAGS, link: ROOT_LINK })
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

describe('the files put beside a page, which hold its moved inline scripts and its early file', () => {
  const MOVED = /src="([^"]*(?:inline|\.early)\.[0-9a-f]{12}\.js)"/g
  const withCode = (head: string): string => `${head}<script>go()</script>`
  const fitted = (head: string, path: string, body = '<div id="app"></div>'): { srcs: string[], files: string[], text: string } => {
    const text = page(withCode(head)).replace('<div id="app"></div>', body)
    const result = fitPage(text, path, OPTIONS)
    return { srcs: [...result.text.matchAll(MOVED)].map((found) => found[1] as string), files: result.files.map((file) => file.path), text: result.text }
  }

  it('are named from the root in a page whose own files are, and relative to the page in every other, as the SDK\'s other addresses are', () => {
    const root = fitted('<script type="module" src="/assets/a.js"></script>', 'inbox/index.html')
    expect(root.files).toHaveLength(1)
    expect(root.srcs).toEqual([`/${root.files[0] as string}`])
    expect(root.files[0]).toMatch(/^inbox\/inline\.[0-9a-f]{12}\.js$/)
    const relative = fitted('<script type="module" src="./assets/a.js"></script>', 'inbox/index.html')
    expect(relative.srcs).toEqual([`./${(relative.files[0] as string).slice('inbox/'.length)}`])
    expect(fitted('<p>x</p>', 'index.html').srcs).toEqual([expect.stringMatching(/^\.\/inline\./)])
  })

  it('are named from the root for the early file of an element\'s handler too, with each folder of the page escaped as an address is', () => {
    const result = fitted('<link rel="stylesheet" href="/a.css">', 'my docs/a#b/page.html', '<button onclick="go()">x</button>')
    expect(result.files).toHaveLength(2)
    expect(result.srcs).toHaveLength(2)
    for (const file of result.files) expect(result.srcs, file).toContain(`/${file.replace('my docs/a#b/', 'my%20docs/a%23b/')}`)
    expect(result.files.some((file) => file.includes('.early.'))).toBe(true)
  })

  it('are named from the root for the early file of an image\'s handler too, the same way', () => {
    const result = fitted('<link rel="stylesheet" href="/a.css">', 'my docs/a#b/page.html', '<img src="a.png" onerror="go()">')
    expect(result.files.map((file) => (isInlineFile(file) ? 'inline' : 'early'))).toEqual(['inline', 'early'])
    expect(result.srcs).toHaveLength(2)
    for (const file of result.files) expect(result.srcs, file).toContain(`/${file.replace('my docs/a#b/', 'my%20docs/a%23b/')}`)
  })

  it('are named beside the folder a <base> leads to, from the root or relative to it', () => {
    const result = fitted('<base href="/docs/"><script type="module" src="/a.js"></script>', 'docs/guide/page.html')
    expect(result.srcs).toHaveLength(1)
    expect(result.files).toEqual([`docs/${result.srcs[0]?.split('/').pop() as string}`])
    expect(result.srcs[0]).toMatch(/^\/docs\/inline\.[0-9a-f]{12}\.js$/)
  })

  it('leave a page unchanged when it is fitted again, in either form: the moved file is already an external script', () => {
    for (const head of ['<script type="module" src="/assets/a.js"></script>', '<script type="module" src="./assets/a.js"></script>']) {
      const first = fitPage(page(withCode(head)), 'inbox/index.html', OPTIONS)
      expect(fitPage(first.text, 'inbox/index.html').text).toBe(first.text)
      expect(fitPage(first.text, 'inbox/index.html').files).toEqual([])
    }
  })

  it('stay beside the page, relative, where the caller asks for the relative form, as the dev proxy does at the address of the file', () => {
    const text = fitPage(page(withCode('<script type="module" src="/assets/a.js"></script>')), 'inbox/index.html', { form: 'relative' }).text
    expect(text).toMatch(/<script src="\.\/inline\.[0-9a-f]{12}\.js">/)
  })
})

describe('what an address begins as, read as a browser reads it', () => {
  it.each([
    ['/app.js', 'root'], ['\\app.js', 'root'], ['  \\app.js', 'root'], ['\n\t/app.js', 'root'], ['/a/\\b.js', 'root'],
    ['//host/app.js', 'other'], ['\\\\host/app.js', 'other'], ['/\\host/app.js', 'other'], ['\\/host/app.js', 'other'], ['https://host/a.js', 'other'], ['data:text/javascript,1', 'other'], ['', 'other'],
    ['app.js', 'relative'], ['./app.js', 'relative'], ['../app.js', 'relative'], ['a\\b.js', 'relative']
  ] as const)('reads %j as %s', (address, kind) => {
    expect(kindOfAddress(address)).toBe(kind)
    expect(beginsAtRoot(address)).toBe(kind === 'root')
  })
})
