// The one rule that decides the form of the addresses `build` writes of its own (the visitor page's two scripts, the link to the manifest, the files
// its moved inline scripts and handlers go into): they must hold wherever the page's own code runs, so the page's own scripts decide, a style sheet
// decides only where the page has no script of its own, and a `<base>` counts for what stands after it. A row of the table in `page-head.ts` is a row here.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { visitorOptions } from '../src/bundle/visitor.ts'
import { ALL_ROWS, pageOf } from './page-form-rows.ts'

const OPTIONS = visitorOptions({ mode: 'page', address: 'mysite.eth' })
const page = (head: string): string => `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>t</title>\n${head}\n</head>\n<body><div id="app"></div></body>\n</html>\n`
/** Where an address of the page leads when the page is answered at `at`. */
const leads = (address: string, at: string): string => new URL(address, `https://site.example${at}`).pathname
const GATE = 'orivon-gate/core.js'
const DEEP = '/inbox/42'
const PATH = '/ipfs/bafycid/'

describe('the form of the addresses build writes, by what the page itself loads', () => {
  it.each(ALL_ROWS)('is $form for $name', (row) => {
    const { form } = row
    const path = row.path ?? 'index.html'
    const up = '../'.repeat(path.split('/').length - 1)
    const fitted = fitPage(pageOf(row), path, OPTIONS)
    const tag = /<script src="([^"]*orivon-gate\/core\.js)">/.exec(fitted.text)?.[1] as string
    const link = /<link rel="orivon-manifest" href="([^"]+)"/.exec(fitted.text)?.[1] as string
    const moved = /<script[^>]* src="([^"]*\.inline\.[0-9a-f]{12}\.js)"/.exec(fitted.text)?.[1]
    expect(tag).toBe(form === 'root' ? `/${GATE}` : `${up}${GATE}`)
    expect(link).toBe(form === 'root' ? '/.well-known/orivon.json' : `${up}.well-known/orivon.json`)
    if (moved !== undefined) expect(moved.startsWith(form === 'root' ? '/' : './'), moved).toBe(true)
    expect(fitted.findings.filter((found) => found.level === 'problem')).toEqual([])
  })

  it.each(ALL_ROWS.filter((row) => row.path === undefined))('holds where the form holds, and nowhere else: $name', (row) => {
    const tag = /<script src="([^"]*orivon-gate\/core\.js)">/.exec(fitPage(pageOf(row), 'index.html', OPTIONS).text)?.[1] as string
    expect(leads(tag, DEEP)).toBe(row.form === 'root' ? `/${GATE}` : `/inbox/${GATE}`)
    expect(leads(tag, PATH)).toBe(row.form === 'root' ? `/${GATE}` : `${PATH}${GATE}`)
  })

  it.each(ALL_ROWS)('is the same bytes when the same sources are built again, and when the output is fitted again with the visitor page off: $name', (row) => {
    const first = fitPage(pageOf(row), row.path ?? 'docs/index.html', OPTIONS)
    expect(fitPage(pageOf(row), row.path ?? 'docs/index.html', OPTIONS)).toEqual(first)
    expect(fitPage(first.text, row.path ?? 'docs/index.html').text).toBe(first.text)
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
