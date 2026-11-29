// fitPage and the early file of a page: where its tag stands (right before the first element that holds a handler, whatever its event, one tag a page, none without
// such a handler), the file's name, folder and address, which rows it holds and which the handlers file keeps (the window's, those of <html> and <head>), where the
// handlers file stands, which tells the early file the body has been read, and what a second pass over the page does.
import { describe, expect, it } from 'vitest'
import { earlyFile } from '../src/bundle/page-early.ts'
import { listenerFile } from '../src/bundle/page-handlers.ts'
import { fitPage, isFittedFile } from '../src/bundle/page.ts'
import { visitorOptions } from '../src/bundle/visitor.ts'
import { hint } from '../src/findings.ts'
import * as words from '../src/words.ts'

const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
const tag = (name: string, up = './'): string => `<script src="${up}${name}"></script>`
type Fitted = ReturnType<typeof fitPage>
/** The path of the file of that kind the page was fitted into, from the site's root; empty when there is none. */
const fileOf = (fitted: Fitted, kind: 'early' | 'handlers'): string => fitted.files.find((file) => file.path.includes(`.${kind}.`))?.path ?? ''
const textOf = (fitted: Fitted, kind: 'early' | 'handlers'): string => fitted.files.find((file) => file.path.includes(`.${kind}.`))?.text ?? ''
/** The name of the file, without its folder. */
const nameOf = (fitted: Fitted, kind: 'early' | 'handlers'): string => fileOf(fitted, kind).split('/').at(-1) ?? ''
const PRELOAD = `<link rel="preload" as="style" href="a.css" onload="this.rel='stylesheet'">`
const MARKED = (id: number): string => `data-orivon-on="${String(id)}"`
/** What the handlers file holds when no row of the window or of <html> or <head> is in it: the one line that tells the early file. */
const TELL = listenerFile('index.html', [], true)

describe('the tag of the early file', () => {
  it('stands in the head right before the first element that holds a handler, and the handlers file, which tells it the body has been read, stands at the end of the body', () => {
    const fitted = fitPage(`<head><title>t</title>${PRELOAD}</head><body><button onclick="go()">b</button></body>`, 'index.html')
    expect(fitted.text).toBe(`<head><title>t</title>${tag(nameOf(fitted, 'early'))}<link rel="preload" as="style" href="a.css" ${MARKED(1)}>${LINK}</head><body><button ${MARKED(2)}>b</button>${tag(nameOf(fitted, 'handlers'))}</body>`)
    expect(fitted.files.map((file) => file.path)).toEqual([fileOf(fitted, 'early'), fileOf(fitted, 'handlers')])
    expect(nameOf(fitted, 'early')).toMatch(/^index\.early\.[0-9a-f]{12}\.js$/)
    expect(textOf(fitted, 'early')).toBe(earlyFile('index.html', [
      { id: 1, event: 'load', window: false, code: "this.rel='stylesheet'" },
      { id: 2, event: 'click', window: false, code: 'go()' }
    ]))
    expect(textOf(fitted, 'handlers')).toBe(TELL)
  })

  it('stands in the body, right before the element, when the first such element is in the body, and a page that holds only such handlers has the one-line handlers file', () => {
    const fitted = fitPage(`<head><title>t</title></head><body><p>x</p><img src="a.png" onerror="this.src='b.png'"><p>y</p></body>`, 'index.html')
    expect(fitted.text).toBe(`<head><title>t</title>${LINK}</head><body><p>x</p>${tag(nameOf(fitted, 'early'))}<img src="a.png" ${MARKED(1)}><p>y</p>${tag(nameOf(fitted, 'handlers'))}</body>`)
    expect(fitted.files.map((file) => file.path)).toEqual([fileOf(fitted, 'early'), fileOf(fitted, 'handlers')])
    expect(textOf(fitted, 'handlers')).toBe(TELL)
    expect(fitted.findings).toEqual([hint('index.html', words.pageEarlyMoved(1, fileOf(fitted, 'early')))])
  })

  it('is one tag a page, ahead of the first such element only, however many follow it', () => {
    const page = `<head>${PRELOAD}</head><body><img src="a.png" onerror="e()"><iframe src="f.html" onload="f()"></iframe><video src="v.mp4" onloadeddata="v()"></video></body>`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text.match(/\.early\./g)).toHaveLength(1)
    expect(fitted.text.indexOf(nameOf(fitted, 'early'))).toBeLessThan(fitted.text.indexOf('<link rel="preload"'))
    expect(fitted.files).toHaveLength(2)
    expect(textOf(fitted, 'early').match(/\n {4}\[\d+, "/g)).toHaveLength(4)
  })

  it('stands right before the first element that holds a row, whatever its event, and holds the rows of every element after it', () => {
    const page = '<body><button onclick="c()">b</button><img src="a.png" onerror="e()"><p onclick="d()">p</p></body>'
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toBe(`${LINK}<body>${tag(nameOf(fitted, 'early'))}<button ${MARKED(1)}>b</button><img src="a.png" ${MARKED(2)}><p ${MARKED(3)}>p</p>${tag(nameOf(fitted, 'handlers'))}</body>`)
    expect(textOf(fitted, 'early')).toContain('[1, "click", false,')
    expect(textOf(fitted, 'early')).toContain('[2, "error", false,')
    expect(textOf(fitted, 'early')).toContain('[3, "click", false,')
    expect(textOf(fitted, 'handlers')).toBe(TELL)
  })

  it('stands right before <body> when <body> holds the first row that is not the window\'s, and the head is where the parser puts a script ahead of it', () => {
    const fitted = fitPage('<html><head><title>t</title></head><body onclick="c()"><p>x</p></body></html>', 'index.html')
    expect(fitted.text).toBe(`<html><head><title>t</title>${LINK}</head>${tag(nameOf(fitted, 'early'))}<body ${MARKED(1)}><p>x</p>${tag(nameOf(fitted, 'handlers'))}</body></html>`)
    expect(textOf(fitted, 'early')).toContain('[1, "click", false,')
  })

  it('names two files, in the order of the page, for a page that holds a row of the window: two hints, each for its own file', () => {
    const fitted = fitPage('<body onresize="r()"><img src="a.png" onerror="e()"><button onclick="c()">b</button></body>', 'index.html')
    expect(fitted.files.map((file) => file.path.split('.')[1])).toEqual(['early', 'handlers'])
    expect(textOf(fitted, 'early')).toContain('[2, "error", false,')
    expect(textOf(fitted, 'early')).toContain('[3, "click", false,')
    expect(textOf(fitted, 'handlers')).toContain('[1, "resize", true,')
    expect(fitted.findings).toEqual([
      hint('index.html', words.pageEarlyMoved(2, fileOf(fitted, 'early'))),
      hint('index.html', words.pageHandlersMoved(1, fileOf(fitted, 'handlers')))
    ])
  })

  it('keeps the rows of <html> and <head> in the handlers file, which nothing can stand ahead of, and never puts the early file ahead of either', () => {
    const fitted = fitPage('<html onclick="h()"><head onclick="g()"><title>t</title></head><body><img src="a.png" onerror="e()"></body></html>', 'index.html')
    expect(fitted.text).toBe(`<html ${MARKED(1)}><head ${MARKED(2)}><title>t</title>${LINK}</head><body>${tag(nameOf(fitted, 'early'))}<img src="a.png" ${MARKED(3)}>${tag(nameOf(fitted, 'handlers'))}</body></html>`)
    expect(textOf(fitted, 'early')).toContain('[3, "error", false,')
    expect(textOf(fitted, 'early')).not.toContain('"click"')
    expect(textOf(fitted, 'handlers')).toContain('[1, "click", false,')
    expect(textOf(fitted, 'handlers')).toContain('[2, "click", false,')
    expect(textOf(fitted, 'handlers')).toContain('dispatchEvent')
    expect(fitted.findings).toEqual([
      hint('index.html', words.pageEarlyMoved(1, fileOf(fitted, 'early'))),
      hint('index.html', words.pageHandlersMoved(2, fileOf(fitted, 'handlers')))
    ])
  })

  it('has no early file for a page whose only rows are the window\'s, <html>\'s and <head>\'s: the handlers file keeps them and tells nothing', () => {
    const fitted = fitPage('<html onclick="h()"><head><title>t</title></head><body onload="start()"><p>x</p></body></html>', 'index.html')
    expect(fitted.files.map((file) => file.path.split('.')[1])).toEqual(['handlers'])
    expect(fitted.text).not.toContain('.early.')
    expect(textOf(fitted, 'handlers')).not.toContain('dispatchEvent')
    expect(fitted.findings).toEqual([hint('index.html', words.pageHandlersMoved(2, fileOf(fitted, 'handlers')))])
  })

  it('is on a line of its own, as the element is indented, in a page written on several lines', () => {
    const fitted = fitPage('<html>\n<head>\n  <title>t</title>\n  <script src="a.js"></script>\n  <link rel="preload" as="style" href="a.css" onload="go()">\n</head>\n<body></body>\n</html>\n', 'index.html')
    expect(fitted.text).toContain(`  <script src="a.js"></script>\n  ${tag(nameOf(fitted, 'early'))}\n  <link rel="preload" as="style" href="a.css" ${MARKED(1)}>\n`)
  })

  it.each(['load', 'error', 'abort', 'loadstart', 'suspend', 'emptied', 'stalled', 'loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 'durationchange', 'play', 'playing', 'waiting', 'ended',
    'click', 'input', 'change', 'submit', 'keydown', 'mouseover', 'progress', 'timeupdate', 'toggle', 'focus', 'scroll', 'animationstart'])('is written for a handler of %s on an element, with the handlers file that tells it', (event) => {
    const fitted = fitPage(`<body><video src="v.mp4" on${event}="x()"></video></body>`, 'index.html')
    expect(fitted.files.map((file) => file.path.split('.')[1])).toEqual(['early', 'handlers'])
    expect(fitted.text).toContain(`${tag(nameOf(fitted, 'early'))}<video src="v.mp4" ${MARKED(1)}>`)
    expect(textOf(fitted, 'early')).toContain(`var types = ${JSON.stringify([event])};`)
    expect(textOf(fitted, 'handlers')).toBe(TELL)
  })

  it.each([
    ['a load of the window, on <body>', '<body onload="start()"><p>x</p></body>'],
    ['a load of the window, on <frameset>', '<frameset onload="start()"><frame src="a.html"></frameset>'],
    ['an empty attribute', '<body><img src="a.png" onerror="  "></body>'],
    ['text in a template that declares a shadow root', '<body><div><template shadowrootmode="open"><img src="a.png" onerror="e()"></template></div></body>'],
    ['a name that is no event', '<body><img src="a.png" onerrorx="e()"></body>']
  ])('is not written, and the handlers file does not name its events, for %s', (_name, page) => {
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files.some((file) => file.path.includes('.early.'))).toBe(false)
    expect(fitted.text).not.toContain('.early.')
    for (const file of fitted.files) expect(file.text).not.toContain('DOMContentLoaded')
    for (const file of fitted.files) expect(file.text).not.toContain('dispatchEvent')
  })

  it('is written for the element of a body that also holds a window load, which stays the handlers file\'s', () => {
    const fitted = fitPage('<body onload="start()"><img src="a.png" onerror="e()"></body>', 'index.html')
    expect(fitted.text).toBe(`${LINK}<body ${MARKED(1)}>${tag(nameOf(fitted, 'early'))}<img src="a.png" ${MARKED(2)}>${tag(nameOf(fitted, 'handlers'))}</body>`)
    expect(textOf(fitted, 'handlers')).toContain('[1, "load", true,')
    expect(textOf(fitted, 'handlers')).not.toContain('"error"')
    expect(textOf(fitted, 'handlers')).toContain('dispatchEvent')
    expect(textOf(fitted, 'early')).toContain('[2, "error", false,')
    expect(textOf(fitted, 'early')).not.toContain('[1,')
  })

  it('stands before the outermost <svg>, since a script written inside an svg is an SVG script that takes no src', () => {
    const fitted = fitPage('<body><p>x</p><svg width="9"><g><image href="a.png" onerror="e()"/></g></svg></body>', 'index.html')
    expect(fitted.text).toContain(`<p>x</p>${tag(nameOf(fitted, 'early'))}<svg width="9"><g><image href="a.png" ${MARKED(1)}/></g></svg>`)
    const root = fitPage('<body><svg onload="init()"></svg></body>', 'index.html')
    expect(root.text).toContain(`${tag(nameOf(root, 'early'))}<svg ${MARKED(1)}></svg>`)
    const click = fitPage('<body><p>x</p><svg width="9"><g><rect onclick="r()"/></g></svg></body>', 'index.html')
    expect(click.text).toContain(`<p>x</p>${tag(nameOf(click, 'early'))}<svg width="9"><g><rect ${MARKED(1)}/></g></svg>`)
  })

  it('stands right before an element in the HTML inside a <foreignObject>, which a script of HTML may stand in', () => {
    const fitted = fitPage('<body><svg><foreignObject><img src="a.png" onerror="e()"></foreignObject></svg></body>', 'index.html')
    expect(fitted.text).toContain(`<foreignObject>${tag(nameOf(fitted, 'early'))}<img src="a.png" ${MARKED(1)}></foreignObject>`)
  })

  it('stands ahead of the element that is the first code too, after the text placed ahead of the first code and the manifest link', () => {
    const AHEAD = '<!--AHEAD-->'
    const fitted = fitPage('<head><script src="lib.js" onload="start()"></script></head>', 'index.html', { aheadOfCode: AHEAD })
    expect(fitted.text).toBe(`<head>${AHEAD}${tag(nameOf(fitted, 'early'))}<script src="lib.js" ${MARKED(1)}></script>${LINK}</head>${tag(nameOf(fitted, 'handlers'))}`)
    const body = fitPage('<body><img src="a.png" onerror="e()"></body>', 'index.html', { firstInBody: '<!--BODY-->' })
    expect(body.text).toBe(`${LINK}<body><!--BODY-->${tag(nameOf(body, 'early'))}<img src="a.png" ${MARKED(1)}>${tag(nameOf(body, 'handlers'))}</body>`)
  })

  it('is written in the folder of the page and named from the page, as the handlers file is, whatever the page is called', () => {
    const fitted = fitPage('<body><img src="a.png" onerror="e()"><b onclick="c()"></b></body>', 'docs/guide/page.html')
    expect(fitted.files.map((file) => file.path)).toEqual([`docs/guide/${nameOf(fitted, 'early')}`, `docs/guide/${nameOf(fitted, 'handlers')}`])
    expect(nameOf(fitted, 'early')).toMatch(/^page\.early\./)
    expect(fitted.text).toContain(tag(nameOf(fitted, 'early')))
  })

  it('is written where the <base> before the element resolves, and where the page resolves for one after it', () => {
    const before = fitPage('<head><base href="/x/"></head><body><img src="a.png" onerror="e()"></body>', 'a/index.html')
    expect(before.files.map((file) => file.path.split('/')[0])).toEqual(['x', 'x'])
    const after = fitPage('<body><img src="a.png" onerror="e()"><base href="/x/"><b onclick="c()"></b></body>', 'a/index.html')
    expect(after.files.map((file) => file.path)).toEqual([`a/${nameOf(after, 'early')}`, fileOf(after, 'handlers')])
    expect(fileOf(after, 'handlers').startsWith('x/')).toBe(true)
  })

  it('takes no file for a handler the page cannot fit: a <base> outside the site leaves the page as written', () => {
    const page = '<head><base href="https://cdn.example.com/"></head><body><img src="a.png" onerror="e()"></body>'
    expect(fitPage(page, 'index.html').files).toEqual([])
  })

  it('is the same bytes for the same page every time, and named from each page that holds it', () => {
    const page = '<body><img src="a.png" onerror="e()"></body>'
    expect(fitPage(page, 'index.html')).toEqual(fitPage(page, 'index.html'))
    expect(fitPage(page, 'about.html').files[0]?.path).toMatch(/^about\.early\.[0-9a-f]{12}\.js$/)
    expect(fitPage(page, 'about.html').files[0]?.path).not.toBe(fitPage(page, 'index.html').files[0]?.path)
  })

  it('leaves the handlers file, which tells the early file the body has been read, after every element that holds a row: one past </body> moves it to the end of the page', () => {
    const inside = fitPage('<body><button onclick="c()">b</button><img src="a.png" onerror="e()"></body>', 'index.html')
    expect(inside.text).toBe(`${LINK}<body>${tag(nameOf(inside, 'early'))}<button ${MARKED(1)}>b</button><img src="a.png" ${MARKED(2)}>${tag(nameOf(inside, 'handlers'))}</body>`)
    const early = fitPage('<body><button onclick="c()">b</button></body><img src="a.png" onerror="e()">', 'index.html')
    expect(early.text).toBe(`${LINK}<body>${tag(nameOf(early, 'early'))}<button ${MARKED(1)}>b</button></body><img src="a.png" ${MARKED(2)}>${tag(nameOf(early, 'handlers'))}`)
    const click = fitPage('<body><img src="a.png" onerror="e()"></body><button onclick="c()">b</button>', 'index.html')
    expect(click.text).toBe(`${LINK}<body>${tag(nameOf(click, 'early'))}<img src="a.png" ${MARKED(1)}></body><button ${MARKED(2)}>b</button>${tag(nameOf(click, 'handlers'))}`)
  })

  it('holds the rows of one page and no others: a handler\'s text goes in the file of its page', () => {
    const one = fitPage('<body><img src="a.png" onerror="one()"></body>', 'index.html')
    const two = fitPage('<body><img src="a.png" onerror="two()"></body>', 'index.html')
    expect(textOf(one, 'early')).toContain('one()')
    expect(nameOf(one, 'early')).not.toBe(nameOf(two, 'early'))
  })
})

describe('the address of the early file', () => {
  const ROOT = '<script src="/app.js"></script>'
  const RELATIVE = '<script src="./app.js"></script>'
  const IMG = '<img src="a.png" onerror="e()">'

  it.each([
    ['from the root, as the page\'s own scripts are', ROOT, 'index.html', '/', true],
    ['from the root, in a folder', ROOT, 'docs/guide/page.html', '/docs/guide/', true],
    ['relative, beside the page', RELATIVE, 'index.html', './', false],
    ['relative, in a folder', RELATIVE, 'docs/guide/page.html', './', false],
    ['from the root under a root <base>', '<base href="/">', 'docs/page.html', '/', true]
  ])('follows the form of the page: %s', (_name, own, path, up, root) => {
    const fitted = fitPage(`<head>${own}</head><body>${IMG}<b onclick="c()"></b></body>`, path)
    expect(fitted.text).toContain(`<script src="${up}${nameOf(fitted, 'early')}"></script><img`)
    const handlers = /<script src="([^"]*\.handlers\.[0-9a-f]{12}\.js)"/.exec(fitted.text)?.[1] ?? ''
    expect(handlers.startsWith('/')).toBe(root)
  })

  it('takes the form the caller asks for, as the dev proxy asks for the relative one', () => {
    const fitted = fitPage(`<head>${ROOT}</head><body>${IMG}</body>`, 'docs/page.html', { form: 'relative' })
    expect(fitted.text).toContain(`<script src="./${nameOf(fitted, 'early')}"></script><img`)
  })

  it('follows it with the visitor page placed, as the visitor page\'s own tags do', () => {
    const fitted = fitPage(`<head>${ROOT}</head><body>${IMG}</body>`, 'index.html', visitorOptions({ mode: 'page', address: 'mysite.eth' }))
    expect(fitted.text).toContain(`<script src="/orivon-gate/core.js"></script>`)
    expect(fitted.text).toContain(`<script src="/${nameOf(fitted, 'early')}"></script><img`)
  })
})

describe('a page fitted again', () => {
  it('is unchanged the second time, and writes no file: what moved no longer holds an attribute', () => {
    const page = `<head><title>t</title>${PRELOAD}</head><body><img src="a.png" onerror="this.src='b.png'"><button onclick="c()">b</button></body>`
    const once = fitPage(page, 'index.html')
    expect(once.files).toHaveLength(2)
    const twice = fitPage(once.text, 'index.html')
    expect(twice).toEqual({ text: once.text, files: [], findings: [] })
  })

  it('is unchanged by a pass without the visitor page, after one that placed it', () => {
    const page = '<head><script src="/app.js"></script></head><body><img src="a.png" onerror="e()"></body>'
    const once = fitPage(page, 'index.html', visitorOptions({ mode: 'page', address: 'mysite.eth' }))
    expect(fitPage(once.text, 'index.html').text).toBe(once.text)
  })
})

describe('the files a page is fitted into', () => {
  it.each([
    ['index.inline.0123456789ab.js', true],
    ['docs/page.handlers.0123456789ab.js', true],
    ['index.early.0123456789ab.js', true],
    ['a b/caf%C3%A9.early.0123456789ab.js', true],
    ['index.early.0123456789a.js', false],
    ['index.early.0123456789ab.mjs', false],
    ['index.earlier.0123456789ab.js', false],
    ['early.0123456789ab.js', false]
  ])('are told by isFittedFile: %s is %s', (path, fitted) => {
    expect(isFittedFile(path)).toBe(fitted)
  })

  it('include the early file the page names, whichever form it is written in', () => {
    for (const form of ['root', 'relative'] as const) {
      const fitted = fitPage('<body><img src="a.png" onerror="e()"><b onclick="c()"></b></body>', 'a/index.html', { form })
      for (const file of fitted.files) expect(isFittedFile(file.path), file.path).toBe(true)
    }
  })
})
