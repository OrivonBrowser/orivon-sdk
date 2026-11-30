// fitPage and the early file of a page: where its tag stands (in the head, right before the first element of the head that holds a row and else at the end of the head, one tag
// a page, none without a moved row, and nothing written into the body), the file's name, folder and address, which rows it holds (every element's, the window's, <html>'s and
// <head>'s included) and what a second pass over the page does.
import { describe, expect, it } from 'vitest'
import { earlyFile } from '../src/bundle/page-early.ts'
import { markerOf } from '../src/bundle/page-handlers.ts'
import type { HandlerRow } from '../src/bundle/page-handlers.ts'
import { fitPage, isFittedFile, isInlineFile } from '../src/bundle/page.ts'
import { visitorOptions } from '../src/bundle/visitor.ts'
import { hint } from '../src/findings.ts'
import * as words from '../src/words.ts'

const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
const tag = (name: string, up = './'): string => `<script src="${up}${name}"></script>`
type Fitted = ReturnType<typeof fitPage>
/** The path of the early file the page was fitted into, from the site's root; empty when there is none. */
const fileOf = (fitted: Fitted): string => fitted.files.find((file) => file.path.includes('.early.'))?.path ?? ''
const textOf = (fitted: Fitted): string => fitted.files.find((file) => file.path.includes('.early.'))?.text ?? ''
/** The name of the file, without its folder. */
const nameOf = (fitted: Fitted): string => fileOf(fitted).split('/').at(-1) ?? ''
const PRELOAD = `<link rel="preload" as="style" href="a.css" onload="this.rel='stylesheet'">`

/** The marker of an element whose attributes are these rows. */
const row = (event: string, code: string, window = false): Pick<HandlerRow, 'event' | 'window' | 'code'> => ({ event, window, code })
const MARKER_OF = (...rows: Pick<HandlerRow, 'event' | 'window' | 'code'>[]): string => markerOf(rows)
const MARKED = (...rows: Pick<HandlerRow, 'event' | 'window' | 'code'>[]): string => `onorivon="${MARKER_OF(...rows)}"`
/** The row of an element, as the file holds it. */
const held = (event: string, code: string, window = false): HandlerRow => ({ marker: MARKER_OF(row(event, code, window)), event, window, code })

describe('the tag of the early file', () => {
  it('stands in the head right before the first element of the head that holds a row, and nothing is written into the body', () => {
    const fitted = fitPage(`<head><title>t</title>${PRELOAD}</head><body><button onclick="go()">b</button></body>`, 'index.html')
    expect(fitted.text).toBe(`<head><title>t</title>${tag(nameOf(fitted))}<link rel="preload" as="style" href="a.css" ${MARKED(row('load', "this.rel='stylesheet'"))}>${LINK}</head><body><button ${MARKED(row('click', 'go()'))}>b</button></body>`)
    expect(fitted.files.map((file) => file.path)).toEqual([fileOf(fitted)])
    expect(nameOf(fitted)).toMatch(/^index\.early\.[0-9a-f]{12}\.js$/)
    expect(textOf(fitted)).toBe(earlyFile('index.html', [held('load', "this.rel='stylesheet'"), held('click', 'go()')]))
  })

  it('stands at the end of the head, after the link to the manifest, when no element of the head holds a row, and the body holds no tag', () => {
    const fitted = fitPage(`<head><title>t</title></head><body><p>x</p><img src="a.png" onerror="this.src='b.png'"><p>y</p></body>`, 'index.html')
    expect(fitted.text).toBe(`<head><title>t</title>${LINK}${tag(nameOf(fitted))}</head><body><p>x</p><img src="a.png" ${MARKED(row('error', "this.src='b.png'"))}><p>y</p></body>`)
    expect(fitted.files.map((file) => file.path)).toEqual([fileOf(fitted)])
    expect(fitted.findings).toEqual([hint('index.html', words.pageEarlyMoved(1, fileOf(fitted)))])
  })

  it('is one tag a page, ahead of the first element of the head that holds a row only, however many follow it', () => {
    const page = `<head>${PRELOAD}</head><body><img src="a.png" onerror="e()"><iframe src="f.html" onload="f()"></iframe><video src="v.mp4" onloadeddata="v()"></video></body>`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text.match(/\.early\./g)).toHaveLength(1)
    expect(fitted.text.indexOf(nameOf(fitted))).toBeLessThan(fitted.text.indexOf('<link rel="preload"'))
    expect(fitted.files).toHaveLength(1)
    expect(textOf(fitted).match(/\n {4}\["[0-9a-f]{16}", "/g)).toHaveLength(4)
  })

  it('stands at the end of the head for a page that has no head tags, which is ahead of the first element of the body', () => {
    const fitted = fitPage('<body><button onclick="c()">b</button><img src="a.png" onerror="e()"><p onclick="d()">p</p></body>', 'index.html')
    expect(fitted.text).toBe(`${LINK}${tag(nameOf(fitted))}<body><button ${MARKED(row('click', 'c()'))}>b</button><img src="a.png" ${MARKED(row('error', 'e()'))}><p ${MARKED(row('click', 'd()'))}>p</p></body>`)
  })

  it('holds the row of <body> that is not the window\'s as it holds any element\'s, and the tag is still in the head', () => {
    const fitted = fitPage('<html><head><title>t</title></head><body onclick="c()"><p>x</p></body></html>', 'index.html')
    expect(fitted.text).toBe(`<html><head><title>t</title>${LINK}${tag(nameOf(fitted))}</head><body ${MARKED(row('click', 'c()'))}><p>x</p></body></html>`)
    expect(textOf(fitted)).toContain(`["${MARKER_OF(row('click', 'c()'))}", "click", false,`)
  })

  it('holds the rows of the window, <html> and <head> in the same file, which nothing stands ahead of: the tag is at the end of the head', () => {
    const fitted = fitPage('<html onclick="h()"><head onclick="g()"><title>t</title></head><body onload="start()"><img src="a.png" onerror="e()"></body></html>', 'index.html')
    expect(fitted.text).toBe(
      `<html ${MARKED(row('click', 'h()'))}><head ${MARKED(row('click', 'g()'))}><title>t</title>${LINK}${tag(nameOf(fitted))}</head>` +
      `<body ${MARKED(row('load', 'start()', true))}><img src="a.png" ${MARKED(row('error', 'e()'))}></body></html>`
    )
    expect(fitted.files).toHaveLength(1)
    expect(textOf(fitted)).toContain(`["${MARKER_OF(row('load', 'start()', true))}", "load", true, function (event) {\nstart()\n    }]`)
    expect(textOf(fitted)).toContain(`"click", false, function (event) {\nh()\n`)
    expect(textOf(fitted)).toContain(`"click", false, function (event) {\ng()\n`)
    expect(fitted.findings).toEqual([hint('index.html', words.pageEarlyMoved(4, fileOf(fitted)))])
  })

  it('writes one hint that counts the attributes moved, not the rows the file holds: elements with the same attributes share their rows', () => {
    const fitted = fitPage('<body><button onclick="go()" onfocus="f()">a</button><i onclick="go()" onfocus="f()">b</i><b onclick="go()">c</b></body>', 'index.html')
    expect(fitted.findings).toEqual([hint('index.html', words.pageEarlyMoved(5, fileOf(fitted)))])
    expect(textOf(fitted).match(/\n {4}\["[0-9a-f]{16}", "/g)).toHaveLength(3)
  })

  it('is on a line of its own, as the element is indented, in a page written on several lines', () => {
    const fitted = fitPage('<html>\n<head>\n  <title>t</title>\n  <script src="a.js"></script>\n  <link rel="preload" as="style" href="a.css" onload="go()">\n</head>\n<body></body>\n</html>\n', 'index.html')
    expect(fitted.text).toContain(`  <script src="a.js"></script>\n  ${tag(nameOf(fitted))}\n  <link rel="preload" as="style" href="a.css" ${MARKED(row('load', 'go()'))}>\n`)
  })

  it.each(['load', 'error', 'abort', 'loadstart', 'suspend', 'emptied', 'stalled', 'loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 'durationchange', 'play', 'playing', 'waiting', 'ended',
    'click', 'input', 'change', 'submit', 'keydown', 'mouseover', 'progress', 'timeupdate', 'toggle', 'focus', 'scroll', 'animationstart'])('is written for a handler of %s on an element', (event) => {
    const fitted = fitPage(`<body><video src="v.mp4" on${event}="x()"></video></body>`, 'index.html')
    expect(fitted.files.map((file) => file.path.split('.')[1])).toEqual(['early'])
    expect(fitted.text).toBe(`${LINK}${tag(nameOf(fitted))}<body><video src="v.mp4" ${MARKED(row(event, 'x()'))}></video></body>`)
    expect(textOf(fitted)).toContain(`["${MARKER_OF(row(event, 'x()'))}", "${event}", false,`)
  })

  it.each([
    ['an empty attribute', '<body><img src="a.png" onerror="  "></body>'],
    ['text in a template that declares a shadow root', '<body><div><template shadowrootmode="open"><img src="a.png" onerror="e()"></template></div></body>'],
    ['a name that is no event', '<body><img src="a.png" onerrorx="e()"></body>'],
    ['an attribute that is no code', '<body><img src="a.png" onerror="}"></body>']
  ])('is not written for %s', (_name, page) => {
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files.some((file) => file.path.includes('.early.'))).toBe(false)
    expect(fitted.text).not.toContain('.early.')
    expect(fitted.text).not.toContain('onorivon')
  })

  it.each([
    ['a load of the window, on <body>', '<body onload="start()"><p>x</p></body>'],
    ['a load of the window, on <frameset>', '<frameset onload="start()"><frame src="a.html"></frameset>']
  ])('is written for %s, and the window\'s row is a row of the one file', (_name, page) => {
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files.map((file) => file.path.split('.')[1])).toEqual(['early'])
    expect(textOf(fitted)).toContain('"load", true, function (event) {\nstart()\n')
    expect(fitted.text).toContain(`${tag(nameOf(fitted))}<`)
  })

  it('holds an element\'s rows and a window row of the same <body> under one marker', () => {
    const fitted = fitPage('<body onload="start()" onclick="c()"><img src="a.png" onerror="e()"></body>', 'index.html')
    const marker = MARKER_OF(row('load', 'start()', true), row('click', 'c()'))
    expect(fitted.text).toContain(`<body onorivon="${marker}"><img`)
    expect(textOf(fitted)).toContain(`["${marker}", "load", true,`)
    expect(textOf(fitted)).toContain(`["${marker}", "click", false,`)
  })

  it('writes nothing into the body for an element in an <svg>, a <foreignObject> or after </body>, whose tags no longer need a place of their own', () => {
    for (const page of [
      '<body><p>x</p><svg width="9"><g><image href="a.png" onerror="e()"/></g></svg></body>',
      '<body><svg onload="init()"></svg></body>',
      '<body><svg><foreignObject><img src="a.png" onerror="e()"></foreignObject></svg></body>',
      '<body><button onclick="c()">b</button></body><img src="a.png" onerror="e()">'
    ]) {
      const fitted = fitPage(page, 'index.html')
      expect(fitted.text.slice(fitted.text.indexOf('<body'))).not.toContain('<script src')
      expect(fitted.files.map((file) => file.path.split('.')[1])).toEqual(['early'])
    }
  })

  it('stands ahead of the element that is the first code too, after the text placed ahead of the first code, and ahead of the link to the manifest', () => {
    const AHEAD = '<!--AHEAD-->'
    const fitted = fitPage('<head><script src="lib.js" onload="start()"></script></head>', 'index.html', { aheadOfCode: AHEAD })
    expect(fitted.text).toBe(`<head>${AHEAD}${tag(nameOf(fitted))}<script src="lib.js" ${MARKED(row('load', 'start()'))}></script>${LINK}</head>`)
    const body = fitPage('<body><img src="a.png" onerror="e()"></body>', 'index.html', { firstInBody: '<!--BODY-->' })
    expect(body.text).toBe(`${LINK}${tag(nameOf(body))}<body><!--BODY--><img src="a.png" ${MARKED(row('error', 'e()'))}></body>`)
  })

  it('is written in the folder of the page and named from the page, whatever the page is called', () => {
    const fitted = fitPage('<body><img src="a.png" onerror="e()"><b onclick="c()"></b></body>', 'docs/guide/page.html')
    expect(fitted.files.map((file) => file.path)).toEqual([`docs/guide/${nameOf(fitted)}`])
    expect(nameOf(fitted)).toMatch(/^page\.early\./)
    expect(fitted.text).toContain(tag(nameOf(fitted)))
  })

  it('is written where the <base> before the tag resolves, and where the page resolves when the <base> stands after it', () => {
    const before = fitPage('<head><base href="/x/"></head><body><img src="a.png" onerror="e()"></body>', 'a/index.html')
    expect(before.files.map((file) => file.path.split('/')[0])).toEqual(['x'])
    const after = fitPage('<body><img src="a.png" onerror="e()"><base href="/x/"><b onclick="c()"></b></body>', 'a/index.html')
    expect(after.files.map((file) => file.path)).toEqual([`a/${nameOf(after)}`])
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

  it('holds the rows of one page and no others: a handler\'s text goes in the file of its page', () => {
    const one = fitPage('<body><img src="a.png" onerror="one()"></body>', 'index.html')
    const two = fitPage('<body><img src="a.png" onerror="two()"></body>', 'index.html')
    expect(textOf(one)).toContain('one()')
    expect(nameOf(one)).not.toBe(nameOf(two))
  })

  it('marks the file as one that holds rows, which a count of a build\'s attribute files reads', () => {
    const fitted = fitPage('<body><img src="a.png" onerror="one()"><script>var x = 1</script></body>', 'index.html')
    expect(fitted.files.map((file) => [file.path.split('.')[1], file.rows])).toEqual([['inline', undefined], ['early', true]])
  })
})

describe('the address of the early file', () => {
  const ROOT = '<script src="/app.js"></script>'
  const RELATIVE = '<script src="./app.js"></script>'
  const IMG = '<img src="a.png" onerror="e()">'

  it.each([
    ['from the root, as the page\'s own scripts are', ROOT, 'index.html', '/'],
    ['from the root, in a folder', ROOT, 'docs/guide/page.html', '/docs/guide/'],
    ['relative, beside the page', RELATIVE, 'index.html', './'],
    ['relative, in a folder', RELATIVE, 'docs/guide/page.html', './'],
    ['from the root under a root <base>', '<base href="/">', 'docs/page.html', '/']
  ])('follows the form of the page: %s', (_name, own, path, up) => {
    const fitted = fitPage(`<head>${own}</head><body>${IMG}<b onclick="c()"></b></body>`, path)
    expect(fitted.text).toContain(`<script src="${up}${nameOf(fitted)}"></script></head>`)
  })

  it('takes the form the caller asks for, as the dev proxy asks for the relative one', () => {
    const fitted = fitPage(`<head>${ROOT}</head><body>${IMG}</body>`, 'docs/page.html', { form: 'relative' })
    expect(fitted.text).toContain(`<script src="./${nameOf(fitted)}"></script></head>`)
  })

  it('follows it with the visitor page placed, as the visitor page\'s own tags do', () => {
    const fitted = fitPage(`<head>${ROOT}</head><body>${IMG}</body>`, 'index.html', visitorOptions({ mode: 'page', address: 'mysite.eth' }))
    expect(fitted.text).toContain(`<script src="/orivon-gate/core.js"></script>`)
    expect(fitted.text).toContain(`<script src="/${nameOf(fitted)}"></script></head>`)
  })
})

describe('a page fitted again', () => {
  it('is unchanged the second time, and writes no file: what moved no longer holds an attribute', () => {
    const page = `<head><title>t</title>${PRELOAD}</head><body><img src="a.png" onerror="this.src='b.png'"><button onclick="c()">b</button></body>`
    const once = fitPage(page, 'index.html')
    expect(once.files).toHaveLength(1)
    expect(once.text.match(/ onorivon="[0-9a-f]{16}"/g)).toHaveLength(3)
    expect(once.text).not.toContain('data-orivon-on')
    const twice = fitPage(once.text, 'index.html')
    expect(twice).toEqual({ text: once.text, files: [], findings: [] })
  })

  it('keeps its bytes with an onorivon the source carried on an element that holds no row, which is no attribute of code: nothing moves, nothing is said, no hint counts it', () => {
    const page = '<body><p onorivon="abc123">x</p><button onclick="go()" onorivon="7">b</button><template shadowrootmode="open"><i onorivon="9"></i></template></body>'
    const once = fitPage(page, 'index.html')
    expect(once.text).toContain('<p onorivon="abc123">')
    expect(once.text).toContain('<i onorivon="9">')
    expect(once.findings).toEqual([hint('index.html', words.pageEarlyMoved(1, fileOf(once)))])
    expect(fitPage(once.text, 'index.html')).toEqual({ text: once.text, files: [], findings: [] })
    const bare = fitPage('<body><p onorivon="abc123">x</p></body>', 'index.html')
    expect(bare.files).toEqual([])
    expect(bare.text).toBe(`${LINK}<body><p onorivon="abc123">x</p></body>`)
    expect(bare.findings).toEqual([])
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
    ['index.early.0123456789ab.js', true],
    ['a b/caf%C3%A9.early.0123456789ab.js', true],
    ['docs/page.handlers.0123456789ab.js', false],
    ['index.early.0123456789a.js', false],
    ['index.early.0123456789ab.mjs', false],
    ['index.earlier.0123456789ab.js', false],
    ['early.0123456789ab.js', false]
  ])('are told by isFittedFile: %s is %s', (path, fitted) => {
    expect(isFittedFile(path)).toBe(fitted)
  })

  it.each([
    ['index.inline.0123456789ab.js', true],
    ['index.early.0123456789ab.js', false],
    ['notes.inline.html', false],
    ['notes.inline.early.0123456789ab.js', false],
    ['notes.inline.inline.0123456789ab.js', true],
    ['notes.early.inline.0123456789ab.js', true],
    ['index.inline.0123456789a.js', false]
  ])('are told apart as moved inline scripts by isInlineFile: %s is %s', (path, inline) => {
    expect(isInlineFile(path)).toBe(inline)
  })

  it('include the early file the page names, whichever form it is written in', () => {
    for (const form of ['root', 'relative'] as const) {
      const fitted = fitPage('<body><img src="a.png" onerror="e()"><b onclick="c()"></b></body>', 'a/index.html', { form })
      for (const file of fitted.files) expect(isFittedFile(file.path), file.path).toBe(true)
    }
  })
})
