// A frame's page that the policy of the page holding the frame stops, said wherever that page is written: in the `srcdoc` of the frame or in a `data:` address of its
// `src`, and in a frame inside it, down to FRAME_DEPTH frames. What the policy stops there is a script with its text, an `on...=` attribute, a script whose `src` is a
// `data:` address, and an `<object data>` or an `<embed src>`. A frame under `sandbox` with no `allow-scripts` runs no script, so only an object or an embed is said there.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { FRAME_DEPTH, readFrame } from '../src/bundle/page-frame.ts'
import { readDataPage } from '../src/bundle/page-data.ts'
import { readPage } from '../src/bundle/page-read.ts'
import { warning } from '../src/findings.ts'
import type { Finding } from '../src/findings.ts'
import * as words from '../src/words.ts'
import type { FrameThing } from '../src/words.ts'

// These are about what is said of a frame's page as written; moving the scripts of a `data:` one is in `bundle-page-data-frame.test.ts`.
const KEEP = { keepDataFrames: true }
const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
/** The head of a page that has the link already, so that `fitPage` writes nothing into it and the first line of what follows is line 4. */
const HEAD = `<!doctype html>\n<html><head><title>t</title>${LINK}</head>\n<body>\n`
const pageOf = (body: string): string => `${HEAD}${body}\n</body></html>\n`
const said = (line: number, where: 'srcdoc' | 'data', things: FrameThing[], inside = false): Finding => warning('index.html', words.pageFrame(line, where, things, inside))
/** The text of an attribute value written in double quotes. */
const quoted = (html: string): string => html.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
/** A `data:` address of `text/html` that holds `html`, percent-encoded as `encodeURIComponent` writes it, then with the quote of the attribute escaped. */
const dataOf = (html: string, head = 'text/html'): string => `data:${head},${encodeURIComponent(html)}`
const base64Of = (html: string, head = 'text/html;base64'): string => `data:${head},${Buffer.from(html, 'utf8').toString('base64')}`
const srcdocFrame = (html: string, attributes = ''): string => `<iframe${attributes} srcdoc="${quoted(html)}"></iframe>`
const dataFrame = (address: string, attributes = ''): string => `<iframe${attributes} src="${quoted(address)}"></iframe>`

/** What `fitPage` says of a page whose body is `body`, after it has been checked that nothing was moved, and that a second pass over the result says the same. */
function saidOf (body: string): Finding[] {
  const page = pageOf(body)
  const fitted = fitPage(page, 'index.html', KEEP)
  expect(fitted.text).toBe(page)
  expect(fitted.files).toEqual([])
  const again = fitPage(fitted.text, 'index.html', KEEP)
  expect(again.text).toBe(fitted.text)
  expect(again.findings).toEqual(fitted.findings)
  return fitted.findings
}

const SCRIPT = '<script>a()</script>'
const HANDLER = '<p onclick="a()">x</p>'

describe('the page a data: address holds', () => {
  it('is the text of a text/html address, percent-encoded or base64, with or without a charset, in any case and with blanks where the standard allows them', () => {
    const html = '<script>a("é")</script>'
    expect(readDataPage(dataOf(html))).toBe(html)
    expect(readDataPage(dataOf(html, 'text/html;charset=utf-8'))).toBe(html)
    expect(readDataPage(dataOf(html, 'TEXT/HTML'))).toBe(html)
    expect(readDataPage(dataOf(html, ' text/html '))).toBe(html)
    expect(readDataPage(base64Of(html))).toBe(html)
    expect(readDataPage(base64Of(html, 'text/html;charset=utf-8;base64'))).toBe(html)
    expect(readDataPage(base64Of(html, 'text/html; BASE64'))).toBe(html)
    expect(readDataPage(`DATA:text/html,${encodeURIComponent(html)}`)).toBe(html)
  })

  it('reads the address as a URL parser does: leading blanks, a tab or a line break inside, a fragment, and a percent sign that starts no escape', () => {
    expect(readDataPage('  \n data:text/html,<b>x</b>')).toBe('<b>x</b>')
    expect(readDataPage('da\tta:text/html,<b>x</b>')).toBe('<b>x</b>')
    expect(readDataPage('data:text/html,<b>x</b>#top')).toBe('<b>x</b>')
    expect(readDataPage('data:text/html,<b>100%</b> %zz')).toBe('<b>100%</b> %zz')
    expect(readDataPage('data:text/html,<p onclick="a()">')).toBe('<p onclick="a()">')
  })

  it('is read in the charset the address names when a browser knows it, and as UTF-8 when it does not', () => {
    expect(readDataPage('data:text/html;charset=iso-8859-1,%E9')).toBe('é')
    expect(readDataPage(`data:text/html;charset=utf-16le;base64,${Buffer.from('<b>', 'utf16le').toString('base64')}`)).toBe('<b>')
    expect(readDataPage('data:text/html;charset=no-such-charset,%C3%A9')).toBe('é')
  })

  it('is no page when the type is not text/html, there is none, the address is no data: one, or the body does not decode', () => {
    for (const address of [
      'data:text/plain,<script>a()</script>', 'data:image/svg+xml,<svg/>', 'data:,<script>a()</script>', 'data:;base64,PHNjcmlwdD4=', 'data:text/htmlx,<b>', 'data:application/xhtml+xml,<b>',
      'data:text/html<script>a()</script>', 'data:text/html;base64,!!!!', 'data:text/html;base64,A', 'data:text/html;base64,PHN=jcmlwdD4=',
      'https://example.com/a.html', 'javascript:a()', 'frame.html', ''
    ]) expect(readDataPage(address), address).toBeUndefined()
  })

  it('takes the blanks of a base64 body out, and the padding too when it is not needed, as a browser does', () => {
    expect(readDataPage('data:text/html;base64,PHNj cmlw\ndD4=')).toBe('<script>')
    expect(readDataPage('data:text/html;base64,PHNjcmlwdD4=')).toBe('<script>')
    expect(readDataPage('data:text/html;base64,PHNjcmlwdD4')).toBe('<script>')
  })
})

describe('a frame whose src is a data: address of an HTML page', () => {
  it('is said once for a script with its text, at the line of the src attribute, and the page is left exactly as it was', () => {
    expect(saidOf(`<p>x</p>\n<iframe\n  title="t"\n  src="${quoted(dataOf(SCRIPT))}"></iframe>`)).toEqual([said(7, 'data', ['script'])])
  })

  it('is said for a handler, written percent-encoded, base64 or as plain text, and for each frame on its own line', () => {
    expect(saidOf(dataFrame(dataOf(HANDLER)))).toEqual([said(4, 'data', ['handler'])])
    expect(saidOf(dataFrame(base64Of(HANDLER)))).toEqual([said(4, 'data', ['handler'])])
    expect(saidOf(dataFrame('data:text/html,<p onclick="a()">x</p>'))).toEqual([said(4, 'data', ['handler'])])
    expect(saidOf(`${dataFrame(dataOf(SCRIPT))}\n${dataFrame(dataOf('<p>c</p>'))}\n${dataFrame(base64Of(SCRIPT))}`)).toEqual([said(4, 'data', ['script']), said(6, 'data', ['script'])])
  })

  it('is said for a script of an svg, a module, a script whose src is a data: address and an object, each by its own words', () => {
    expect(saidOf(dataFrame(dataOf('<svg><script>a()</script></svg>')))).toEqual([said(4, 'data', ['script'])])
    expect(saidOf(dataFrame(dataOf('<script type="module">a()</script>')))).toEqual([said(4, 'data', ['script'])])
    expect(saidOf(dataFrame(dataOf('<script src="data:text/javascript,a()"></script>')))).toEqual([said(4, 'data', ['data script'])])
    expect(saidOf(dataFrame(dataOf('<object data="pic.svg"></object>')))).toEqual([said(4, 'data', ['object'])])
    expect(saidOf(dataFrame(dataOf('<embed src="pic.svg">')))).toEqual([said(4, 'data', ['object'])])
  })

  it('is said for a frame in a template, as for any frame', () => {
    expect(saidOf(`<template>${dataFrame(dataOf(SCRIPT))}</template>`)).toEqual([said(4, 'data', ['script'])])
  })

  it.each([
    ['a script that names a file of the site by its whole address', '<script src="https://site.example/frame.js"></script>'],
    ['a script that names a file', '<script src="frame.js"></script>'],
    ['text only', '<p>text only</p>'],
    ['a block of data', '<script type="application/json">{"a":1}</script>'],
    ['a handler with a blank value', '<p onclick="">x</p>'],
    ['a script never closed', '<script>a()'],
    ['a script whose data: address is never closed', '<script src="data:text/javascript,a()">'],
    ['a script in a template', '<template><script>a()</script></template>'],
    ['a javascript: address', '<a href="javascript:a()">x</a>'],
    ['an <object> with no data and an <embed> with no src', '<object type="text/html"></object><embed type="text/html">']
  ])('is not said for a page that holds %s', (_name, html) => {
    expect(saidOf(dataFrame(dataOf(html)))).toEqual([])
  })

  it('is not said when the address is no HTML page: another type, no type, a body that does not decode, a frame of the site, a javascript: address', () => {
    expect(saidOf(dataFrame(dataOf(SCRIPT, 'text/plain')))).toEqual([])
    expect(saidOf(dataFrame(dataOf('<svg xmlns="http://www.w3.org/2000/svg"><script>a()</script></svg>', 'image/svg+xml')))).toEqual([])
    expect(saidOf(dataFrame(`data:,${encodeURIComponent(SCRIPT)}`))).toEqual([])
    expect(saidOf(dataFrame('data:text/html;base64,!!!!'))).toEqual([])
    expect(saidOf('<iframe src="frame.html"></iframe><iframe src="javascript:a()"></iframe>')).toEqual([
      warning('index.html', words.pageJavascriptAddress(4, 'iframe', 'src'))
    ])
  })

  it('is not said for an element that only has the name of a frame, or for a src on another element', () => {
    expect(saidOf(`<frame src="${quoted(dataOf(SCRIPT))}">`)).toEqual([])
    expect(saidOf(`<div src="${quoted(dataOf(SCRIPT))}"></div>`)).toEqual([])
    expect(saidOf(`<svg><iframe src="${quoted(dataOf(SCRIPT))}"></iframe></svg>`)).toEqual([])
  })

  it('is read from its srcdoc, as a browser does, when it has both', () => {
    expect(saidOf(`<iframe srcdoc="" src="${quoted(dataOf(SCRIPT))}"></iframe>`)).toEqual([])
    expect(saidOf(`<iframe srcdoc="${quoted(SCRIPT)}" src="${quoted(dataOf('<p>x</p>'))}"></iframe>`)).toEqual([said(4, 'srcdoc', ['script'])])
  })
})

describe('a srcdoc page that holds more than a script and a handler', () => {
  it('is said for a script whose src is a data: address, and for an <object> and an <embed>, as for a page', () => {
    expect(saidOf(srcdocFrame('<script src="data:text/javascript,a()"></script>'))).toEqual([said(4, 'srcdoc', ['data script'])])
    expect(saidOf(srcdocFrame('<svg><script href="data:text/javascript,a()"></script></svg>'))).toEqual([said(4, 'srcdoc', ['data script'])])
    expect(saidOf(srcdocFrame('<script type="module" src=" DATA:text/javascript,a()"></script>'))).toEqual([said(4, 'srcdoc', ['data script'])])
    expect(saidOf(srcdocFrame('<object data="pic.svg"></object>'))).toEqual([said(4, 'srcdoc', ['object'])])
    expect(saidOf(srcdocFrame('<embed src="pic.svg">'))).toEqual([said(4, 'srcdoc', ['object'])])
  })

  it('names every kind it holds once, in one warning', () => {
    expect(saidOf(srcdocFrame(`${SCRIPT}${HANDLER}<script src="data:text/javascript,b()"></script><object data="a.svg"></object><embed src="b.svg">`)))
      .toEqual([said(4, 'srcdoc', ['script', 'handler', 'data script', 'object'])])
  })

  it.each([
    ['a script that names a file', '<script src="frame.js"></script>'],
    ['a script whose data: address is never closed, which no browser runs', '<script src="data:text/javascript,a()">'],
    ['a data: address on an element that is no script', '<img src="data:image/png;base64,AAAA"><a href="data:text/html,x">x</a><link rel="stylesheet" href="data:text/css,a{}">'],
    ['a data: address in a block of data', '<script type="application/json" src="data:text/javascript,a()"></script>'],
    ['an <object> with no data and an <embed> with no src', '<object type="text/html"></object><embed type="text/html">'],
    ['an <object> of an <svg>, which is no <object>', '<svg><object data="a.svg"></object></svg>'],
    ['an <object> in a template', '<template><object data="a.svg"></object></template>']
  ])('is not said for a page that holds %s', (_name, html) => {
    expect(saidOf(srcdocFrame(html))).toEqual([])
  })
})

describe('a frame inside the page of a frame', () => {
  it('is said at the outer frame for a srcdoc that holds a script, a handler, an <object> and a script with a data: address, once for the frames inside it', () => {
    expect(saidOf(srcdocFrame(srcdocFrame(SCRIPT)))).toEqual([said(4, 'srcdoc', ['script'], true)])
    expect(saidOf(srcdocFrame(srcdocFrame(HANDLER)))).toEqual([said(4, 'srcdoc', ['handler'], true)])
    expect(saidOf(srcdocFrame(srcdocFrame('<object data="a.svg"></object>')))).toEqual([said(4, 'srcdoc', ['object'], true)])
    expect(saidOf(srcdocFrame(srcdocFrame('<script src="data:text/javascript,a()"></script>')))).toEqual([said(4, 'srcdoc', ['data script'], true)])
  })

  it('is said for a data: frame in a srcdoc, a srcdoc frame in a data: frame and a data: frame in a data: frame', () => {
    expect(saidOf(srcdocFrame(dataFrame(dataOf(SCRIPT))))).toEqual([said(4, 'srcdoc', ['script'], true)])
    expect(saidOf(dataFrame(dataOf(srcdocFrame(SCRIPT))))).toEqual([said(4, 'data', ['script'], true)])
    expect(saidOf(dataFrame(dataOf(dataFrame(base64Of(HANDLER)))))).toEqual([said(4, 'data', ['handler'], true)])
  })

  it('says what the page holds itself and what the frame in it holds as one set, and that one of them is inside', () => {
    expect(saidOf(srcdocFrame(`${SCRIPT}${srcdocFrame(HANDLER)}`))).toEqual([said(4, 'srcdoc', ['script', 'handler'], true)])
    expect(saidOf(srcdocFrame(`${SCRIPT}${srcdocFrame(SCRIPT)}`))).toEqual([said(4, 'srcdoc', ['script'], true)])
    expect(saidOf(srcdocFrame(`${SCRIPT}${srcdocFrame('<p>x</p>')}`))).toEqual([said(4, 'srcdoc', ['script'])])
  })

  it('is not said when the frame inside holds nothing, or only what the policy lets run', () => {
    expect(saidOf(srcdocFrame(srcdocFrame('<p>x</p>')))).toEqual([])
    expect(saidOf(srcdocFrame(srcdocFrame('<script src="frame.js"></script>')))).toEqual([])
    expect(saidOf(srcdocFrame('<iframe src="frame.html"></iframe><iframe src="javascript:a()"></iframe>'))).toEqual([])
    expect(saidOf(srcdocFrame(`<template>${srcdocFrame(SCRIPT)}</template>`))).toEqual([])
  })

  it('is read down to FRAME_DEPTH frames: the page of the frame that deep is read, a frame inside that is not', () => {
    const nest = (frames: number, inner: string): string => (frames === 0 ? inner : nest(frames - 1, srcdocFrame(inner)))
    expect(saidOf(nest(FRAME_DEPTH, SCRIPT))).toEqual([said(4, 'srcdoc', ['script'], true)])
    expect(saidOf(nest(FRAME_DEPTH + 1, SCRIPT))).toEqual([])
  })

  it('is said for a frame as deep as the bound when the page that holds it is a data: address', () => {
    const nest = (frames: number, inner: string): string => (frames === 0 ? inner : nest(frames - 1, dataFrame(dataOf(inner))))
    expect(saidOf(nest(FRAME_DEPTH, SCRIPT))).toEqual([said(4, 'data', ['script'], true)])
    expect(saidOf(nest(FRAME_DEPTH + 1, SCRIPT))).toEqual([])
  })
})

describe('a frame under sandbox', () => {
  it.each([
    ['sandbox with no value', ' sandbox'],
    ['an empty sandbox', ' sandbox=""'],
    ['allow-same-origin only', ' sandbox="allow-same-origin"'],
    ['allow-forms and allow-popups', ' sandbox="allow-forms   allow-popups"'],
    ['a token that only looks like allow-scripts', ' sandbox="allow-scripts-x allow-script"'],
    ['SANDBOX in capitals', ' SANDBOX']
  ])('runs no script, so a script, a handler and a data: script in its srcdoc or data: page are not said (%s)', (_name, attributes) => {
    for (const html of [SCRIPT, HANDLER, '<script src="data:text/javascript,a()"></script>']) {
      expect(saidOf(srcdocFrame(html, attributes)), html).toEqual([])
      expect(saidOf(dataFrame(dataOf(html), attributes)), html).toEqual([])
    }
  })

  it.each([
    ['allow-scripts', ' sandbox="allow-scripts"'],
    ['allow-scripts among other tokens', ' sandbox="allow-forms allow-scripts allow-popups"'],
    ['ALLOW-SCRIPTS in capitals, with blanks around', ' sandbox="  ALLOW-SCRIPTS\t"']
  ])('runs its script as written when it has %s, so it is said as a frame without sandbox is', (_name, attributes) => {
    expect(saidOf(srcdocFrame(SCRIPT, attributes))).toEqual([said(4, 'srcdoc', ['script'])])
    expect(saidOf(dataFrame(dataOf(HANDLER), attributes))).toEqual([said(4, 'data', ['handler'])])
  })

  it('still shows an <object> or an <embed> as written, which the policy refuses, so it says that and nothing of a script beside it', () => {
    expect(saidOf(srcdocFrame(`${SCRIPT}${HANDLER}<object data="a.svg"></object>`, ' sandbox'))).toEqual([said(4, 'srcdoc', ['object'])])
    expect(saidOf(dataFrame(dataOf('<embed src="a.svg">'), ' sandbox="allow-same-origin"'))).toEqual([said(4, 'data', ['object'])])
  })

  it('is inherited by the frames inside it: nothing inside runs, whatever their own sandbox says, and an <object> inside is still said', () => {
    expect(saidOf(srcdocFrame(srcdocFrame(SCRIPT, ' sandbox="allow-scripts"'), ' sandbox'))).toEqual([])
    expect(saidOf(srcdocFrame(dataFrame(dataOf(HANDLER)), ' sandbox'))).toEqual([])
    expect(saidOf(srcdocFrame(srcdocFrame(`${SCRIPT}<object data="a.svg"></object>`), ' sandbox'))).toEqual([said(4, 'srcdoc', ['object'], true)])
  })

  it('stops a frame inside that has no allow-scripts, though the frame that holds it runs its own scripts', () => {
    expect(saidOf(srcdocFrame(srcdocFrame(SCRIPT, ' sandbox'), ' sandbox="allow-scripts"'))).toEqual([])
    expect(saidOf(srcdocFrame(`${SCRIPT}${srcdocFrame(HANDLER, ' sandbox')}`, ' sandbox="allow-scripts"'))).toEqual([said(4, 'srcdoc', ['script'])])
    expect(saidOf(srcdocFrame(srcdocFrame(SCRIPT, ' sandbox="allow-scripts"'), ' sandbox="allow-scripts"'))).toEqual([said(4, 'srcdoc', ['script'], true)])
  })
})

describe('what readFrame gives for a frame', () => {
  const frameOf = (markup: string) => {
    const element = readPage(markup).elements.find((one) => one.name === 'iframe')
    if (element === undefined) throw new Error('no frame in the markup')
    return element
  }

  it('is where the frame\'s page is written, what it holds in the order a warning names them, and whether any of it is in a frame inside', () => {
    expect(readFrame(frameOf(srcdocFrame(SCRIPT)))).toEqual({ where: 'srcdoc', things: ['script'], inside: false })
    expect(readFrame(frameOf(dataFrame(dataOf(`${HANDLER}${SCRIPT}`))))).toEqual({ where: 'data', things: ['script', 'handler'], inside: false })
    expect(readFrame(frameOf(srcdocFrame(srcdocFrame('<embed src="a.svg">'))))).toEqual({ where: 'srcdoc', things: ['object'], inside: true })
  })

  it('is nothing for a frame whose page holds nothing the policy stops, or is not written in the frame', () => {
    expect(readFrame(frameOf(srcdocFrame('<p>x</p>')))).toBeUndefined()
    expect(readFrame(frameOf('<iframe src="frame.html"></iframe>'))).toBeUndefined()
    expect(readFrame(frameOf('<iframe></iframe>'))).toBeUndefined()
    expect(readFrame(frameOf(dataFrame(dataOf(SCRIPT, 'text/plain'))))).toBeUndefined()
  })
})

describe('what is said of these frames, with the rest of a page', () => {
  it('says them in the order the page writes them with the other warnings, and leaves the page as it was', () => {
    const page = pageOf(`${dataFrame(dataOf(SCRIPT))}\n<object data="pic.svg"></object>\n${srcdocFrame(srcdocFrame(HANDLER))}\n<svg><script>c()</script></svg>`)
    const fitted = fitPage(page, 'index.html', KEEP)
    expect(fitted.text).toBe(page)
    expect(fitted.findings).toEqual([said(4, 'data', ['script']), warning('index.html', words.pageObject(5)), said(6, 'srcdoc', ['handler'], true), warning('index.html', words.pageSvgScript(7))])
  })

  it('is said once for a frame at the line of the srcdoc, and once for one at the line of the src, when they are written on lines of their own', () => {
    const body = `<iframe\n srcdoc="${quoted(srcdocFrame(SCRIPT))}"></iframe>\n<iframe title="t"\n src="${quoted(dataOf(SCRIPT))}"></iframe>`
    expect(saidOf(body)).toEqual([said(5, 'srcdoc', ['script'], true), said(7, 'data', ['script'])])
  })
})
