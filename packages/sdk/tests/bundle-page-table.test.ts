// The one rule that decides the form of the addresses `build` writes of its own (the visitor page's two scripts, the link to the manifest, the files
// its moved inline scripts and handlers go into): they must hold wherever the page's own code runs, so the page's own scripts decide, a style sheet
// decides only where the page has no script of its own, and a `<base>` counts for what stands after it. A row of the table in `page-head.ts` is a row here.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { visitorOptions } from '../src/bundle/visitor.ts'

const OPTIONS = visitorOptions({ mode: 'page', address: 'mysite.eth' })
const page = (head: string): string => `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>t</title>\n${head}\n</head>\n<body><div id="app"></div></body>\n</html>\n`
/** Where an address of the page leads when the page is answered at `at`. */
const leads = (address: string, at: string): string => new URL(address, `https://site.example${at}`).pathname
const GATE = 'orivon-gate/core.js'
const DEEP = '/inbox/42'
const PATH = '/ipfs/bafycid/'

interface Row {
  name: string
  head: string
  /** The form `build` writes: from the root, or relative. */
  form: 'root' | 'relative'
  path?: string
}

const ROWS: readonly Row[] = [
  { name: 'own scripts from the root only (a relative style sheet decides nothing)', head: '<link rel="stylesheet" href="./a.css"><script type="module" src="/assets/a.js"></script><script>go()</script>', form: 'root' },
  { name: 'own scripts relative only (a style sheet from the root decides nothing)', head: '<link rel="stylesheet" href="/style.css"><script src="./app.js"></script><script>go()</script>', form: 'relative' },
  { name: 'own scripts of both forms: nothing tells', head: '<script src="/a.js"></script><script src="./b.js"></script><script>go()</script>', form: 'relative' },
  { name: 'no own script and a style sheet from the root', head: '<link rel="stylesheet" href="/style.css"><script>go()</script>', form: 'root' },
  { name: 'no own script and a relative style sheet only', head: '<link rel="stylesheet" href="./a.css"><script>go()</script>', form: 'relative' },
  { name: 'no own file at all: all code inline', head: '<style>body{margin:0}</style><script>go()</script>', form: 'relative' },
  { name: 'a root <base> before every address of the page, with relative scripts', head: '<base href="/"><script src="./app.js"></script><script>go()</script>', form: 'root' },
  { name: 'a root <base> first in the head of a page with no own file', head: '<base href="/"><style>body{margin:0}</style><script>go()</script>', form: 'root' },
  { name: 'a root <base> after the first own script, which is relative', head: '<script src="./first.js"></script><base href="/"><script src="later.js"></script><script>go()</script>', form: 'relative' },
  { name: 'a root <base> after the first own script, which is from the root too', head: '<script src="/first.js"></script><base href="/"><script src="later.js"></script><script>go()</script>', form: 'root' },
  { name: 'a root <base> after the first code of a page with no own file', head: '<style>body{margin:0}</style><base href="/"><script>go()</script>', form: 'relative' },
  { name: 'a <base> that is a folder of its own, with relative scripts', head: '<base href="./"><script src="./a.js"></script><script>go()</script>', form: 'relative' },
  { name: 'a <base> that is not the root, with scripts from the root', head: '<base href="./sub/"><script src="/a.js"></script><script>go()</script>', form: 'root' },
  { name: 'scripts of another host only', head: '<script src="https://cdn.example/a.js"></script><script src="//cdn.example/b.js"></script><script>go()</script>', form: 'relative' },
  { name: 'scripts of another host only and a style sheet from the root', head: '<script src="https://cdn.example/a.js"></script><link rel="stylesheet" href="/style.css"><script>go()</script>', form: 'root' },
  { name: 'a module preload from the root, a preload of a style sheet relative', head: '<link rel="modulepreload" href="/chunk.js"><link rel="preload" as="style" href="./a.css"><script>go()</script>', form: 'root' }
]

describe('the form of the addresses build writes, by what the page itself loads', () => {
  it.each(ROWS)('is $form for $name', ({ head, form, path = 'index.html' }) => {
    const fitted = fitPage(page(head), path, OPTIONS)
    const tag = /<script src="([^"]*orivon-gate\/core\.js)">/.exec(fitted.text)?.[1] as string
    const link = /<link rel="orivon-manifest" href="([^"]+)"/.exec(fitted.text)?.[1] as string
    const moved = /<script src="([^"]*\.inline\.[0-9a-f]{12}\.js)">/.exec(fitted.text)?.[1] as string
    expect(tag).toBe(form === 'root' ? `/${GATE}` : GATE)
    expect(link).toBe(form === 'root' ? '/.well-known/orivon.json' : '.well-known/orivon.json')
    expect(moved.startsWith(form === 'root' ? '/' : './') && /\/index\.inline\.[0-9a-f]{12}\.js$/.test(moved), moved).toBe(true)
    expect(fitted.findings.filter((found) => found.level === 'problem')).toEqual([])
  })

  it.each(ROWS)('holds where the form holds, and nowhere else: $name', ({ head, form }) => {
    const tag = /<script src="([^"]*orivon-gate\/core\.js)">/.exec(fitPage(page(head), 'index.html', OPTIONS).text)?.[1] as string
    expect(leads(tag, DEEP)).toBe(form === 'root' ? `/${GATE}` : `/inbox/${GATE}`)
    expect(leads(tag, PATH)).toBe(form === 'root' ? `/${GATE}` : `${PATH}${GATE}`)
  })

  it.each(ROWS)('is the same bytes when the same sources are built again, and when the output is fitted again with the visitor page off: $name', ({ head }) => {
    const first = fitPage(page(head), 'docs/index.html', OPTIONS)
    expect(fitPage(page(head), 'docs/index.html', OPTIONS)).toEqual(first)
    expect(fitPage(first.text, 'docs/index.html').text).toBe(first.text)
  })

  it('writes the form for each page by that page: two pages of one site may differ', () => {
    expect(fitPage(page('<script src="/a.js"></script>'), 'a.html', OPTIONS).text).toContain(`<script src="/${GATE}">`)
    expect(fitPage(page('<script src="./a.js"></script>'), 'b.html', OPTIONS).text).toContain(`<script src="${GATE}">`)
  })
})

describe('the review\'s probes of the form', () => {
  it('keeps the visitor page under a gateway path for a page with a style sheet from the root and a script beside it (probe G)', () => {
    const text = fitPage('<!doctype html><html><head><title>t</title><link rel="stylesheet" href="/style.css"><script src="./app.js"></script></head><body></body></html>', 'index.html', OPTIONS).text
    const srcs = [...text.matchAll(/<script\b[^>]*? src="([^"]+)"/g)].map((found) => leads(found[1] as string, PATH))
    expect(srcs).toEqual([`${PATH}orivon-gate/core.js`, `${PATH}orivon-gate/gate.js`, `${PATH}app.js`])
    expect(leads(/<link rel="orivon-manifest" href="([^"]+)"/.exec(text)?.[1] as string, PATH)).toBe(`${PATH}.well-known/orivon.json`)
  })

  it('keeps the visitor page under a gateway path for a page whose root <base> stands after its first script (probe C)', () => {
    const text = fitPage('<!doctype html><html><head><title>t</title><script src="./first.js"></script><base href="/"><script src="later.js"></script></head><body></body></html>', 'index.html', OPTIONS).text
    const srcs = [...text.matchAll(/<script\b[^>]*? src="([^"]+)"/g)].slice(0, 3).map((found) => leads(found[1] as string, PATH))
    expect(srcs).toEqual([`${PATH}orivon-gate/core.js`, `${PATH}orivon-gate/gate.js`, `${PATH}first.js`])
  })

  it('writes the moved file of a page with no file of its own where its inline code was: beside the page, and from the root under a root <base>', () => {
    const single = '<!doctype html><html><head><title>app</title><style>body{margin:0}</style><script type="module">window.app = 1</script></head><body></body></html>'
    expect(fitPage(single, 'index.html', OPTIONS).text).toMatch(/<script type="module" src="\.\/index\.inline\.[0-9a-f]{12}\.js">/)
    expect(fitPage(single.replace('<head>', '<head><base href="/">'), 'index.html', OPTIONS).text).toMatch(/<script type="module" src="\/index\.inline\.[0-9a-f]{12}\.js">/)
  })
})
