// fitPage and what the policy of a registered site refuses in a frame or an object: an `<iframe>` whose page is written in its `srcdoc` and holds a script with text or an
// `on...=` attribute, an `<object>` with a `data` and an `<embed>` with a `src`. Each is said once, as a warning at the line of what it is written on, and the page is left
// exactly as it was.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { readSrcdoc } from '../src/bundle/page-srcdoc.ts'
import { hint, warning } from '../src/findings.ts'
import type { Finding } from '../src/findings.ts'
import * as words from '../src/words.ts'

const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
/** The head of a page that has the link already, so that `fitPage` writes nothing into it and the first line of what follows is line 4. */
const HEAD = `<!doctype html>\n<html><head><title>t</title>${LINK}</head>\n<body>\n`
const frame = (line: number, holds: 'script' | 'handler' | 'both'): Finding => warning('index.html', words.pageSrcdoc(line, holds))
const object = (line: number): Finding => warning('index.html', words.pageObject(line))
const embed = (line: number): Finding => warning('index.html', words.pageEmbed(line))
const pageOf = (body: string): string => `${HEAD}${body}\n</body></html>\n`
/** The text of an attribute value written in double quotes. */
const quoted = (html: string): string => html.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

/** What `fitPage` says of a page whose body is `body`, after it has been checked that nothing was moved: same bytes, no file, and a second pass over the result says the same. */
function saidOf (body: string): Finding[] {
  const page = pageOf(body)
  const fitted = fitPage(page, 'index.html')
  expect(fitted.text).toBe(page)
  expect(fitted.files).toEqual([])
  const again = fitPage(fitted.text, 'index.html')
  expect(again.text).toBe(fitted.text)
  expect(again.findings).toEqual(fitted.findings)
  return fitted.findings
}

describe('an <iframe> whose page is written in its srcdoc', () => {
  it('is said once for a script with text, at the line of the srcdoc attribute, and the page is left exactly as it was', () => {
    expect(saidOf('<p>x</p>\n<iframe\n  title="t"\n  srcdoc="<script>parent.siteMark(\'y\')</script>"></iframe>')).toEqual([frame(7, 'script')])
  })

  it('is said once for an on...= attribute, as the probe writes it, with the quotes as entities', () => {
    expect(saidOf('<iframe srcdoc="<body onload=&quot;parent.siteMark(\'b\')&quot;>"></iframe>')).toEqual([frame(4, 'handler')])
  })

  it('is said once for both, in one warning that names both', () => {
    expect(saidOf('<iframe srcdoc="<body onload=&quot;a()&quot;><script>b()</script>"></iframe>')).toEqual([frame(4, 'both')])
    expect(saidOf('<iframe srcdoc="<p onclick=&quot;a()&quot;>x</p><script>b()</script><p onclick=&quot;c()&quot;>y</p><script>d()</script>"></iframe>')).toEqual([frame(4, 'both')])
  })

  it.each([
    ['a classic script with no type', '<script>a()</script>'],
    ['a type that is JavaScript, in capitals and with blanks', '<script type=" TEXT/JAVASCRIPT ">a()</script>'],
    ['a module', '<script type="module">a()</script>'],
    ['a script written after the body', '<p>x</p></body><script>a()</script>'],
    ['a script of an svg', '<svg><script>a()</script></svg>'],
    ['a script of an svg, in a CDATA section', '<svg><script><![CDATA[a()]]></script></svg>'],
    ['a script in a foreignObject, which is HTML', '<svg><foreignObject><script>a()</script></foreignObject></svg>']
  ])('is said for %s', (_name, srcdoc) => {
    expect(saidOf(`<iframe srcdoc="${quoted(srcdoc)}"></iframe>`)).toEqual([frame(4, 'script')])
  })

  it.each([
    ['onclick', '<p onclick="a()">x</p>'],
    ['onload of the body, written bare', '<body onload="a()">'],
    ['ONCLICK in capitals', '<p ONCLICK="a()">x</p>'],
    ['an on...= attribute of an svg', '<svg onload="a()"></svg>'],
    ['an on...= attribute that is not first', '<p id="p" class="c" onclick="a()">x</p>']
  ])('is said for %s', (_name, srcdoc) => {
    expect(saidOf(`<iframe srcdoc="${quoted(srcdoc)}"></iframe>`)).toEqual([frame(4, 'handler')])
  })

  it('is said when the page is written with its markup as entities, or in single quotes, or with no quotes at all', () => {
    expect(saidOf('<iframe srcdoc="&lt;script&gt;a()&lt;/script&gt;"></iframe>')).toEqual([frame(4, 'script')])
    expect(saidOf('<iframe srcdoc=\'<script>a()</script>\'></iframe>')).toEqual([frame(4, 'script')])
    expect(saidOf('<iframe srcdoc=&lt;script&gt;a()&lt;/script&gt;></iframe>')).toEqual([frame(4, 'script')])
    expect(saidOf('<IFRAME SRCDOC="<script>a()</script>"></IFRAME>')).toEqual([frame(4, 'script')])
  })

  it('is said for each frame, on the line of each srcdoc', () => {
    expect(saidOf('<iframe srcdoc="<script>a()</script>"></iframe>\n<iframe srcdoc="<p onclick=&quot;b()&quot;>"></iframe>\n<iframe srcdoc="<p>c</p>"></iframe>\n<iframe srcdoc="<script>d()</script>"></iframe>'))
      .toEqual([frame(4, 'script'), frame(5, 'handler'), frame(7, 'script')])
  })

  it('is said for a frame in a template, as for any frame, and for a frame in a table, a head and after </html>', () => {
    expect(saidOf('<template><iframe srcdoc="<script>a()</script>"></iframe></template>')).toEqual([frame(4, 'script')])
    expect(saidOf('<template><template><iframe srcdoc="<p onclick=&quot;a()&quot;>"></iframe></template></template>')).toEqual([frame(4, 'handler')])
    expect(saidOf('</body></html>\n<iframe srcdoc="<script>a()</script>"></iframe>')).toEqual([frame(5, 'script')])
  })

  it('is said for a srcdoc that holds a frame of its own beside its script: the frame is one more element of the page it holds', () => {
    expect(saidOf('<iframe srcdoc="<iframe src=&quot;a.html&quot;></iframe><script>a()</script>"></iframe>')).toEqual([frame(4, 'script')])
  })

  it.each([
    ['text only', '<p>text only</p>'],
    ['nothing', ''],
    ['a script that names a file of the site', '<script src="in-frame.js"></script>'],
    ['a script that names a file, and holds text the browser does not run', '<script src="in-frame.js">a()</script>'],
    ['a script of an svg that names a file', '<svg><script href="in-frame.js"></script></svg>'],
    ['a block of data', '<script type="application/json">{"a":1}</script>'],
    ['an empty script', '<script></script>'],
    ['a script of blanks only', '<script> \n\t </script>'],
    ['a script that is never closed, which no browser runs', '<script>a()'],
    ['a handler with a blank value', '<p onclick="">x</p><p onclick="  ">y</p><p onclick>z</p>'],
    ['an attribute that only looks like a handler', '<p onfoo="a()" data-onclick="b()" onclick2="c()" id="onclick">x</p>'],
    ['a script in a template', '<template><script>a()</script></template>'],
    ['a handler in a template', '<template><p onclick="a()">x</p></template>'],
    ['an import map', '<script type="importmap">{"imports":{}}</script>'],
    ['speculation rules', '<script type="speculationrules">{}</script>'],
    ['a javascript: address', '<a href="javascript:a()">x</a><iframe src="javascript:b()"></iframe>'],
    ['a frame of its own that holds a script', '<iframe srcdoc="&lt;script&gt;a()&lt;/script&gt;"></iframe>']
  ])('is not said for a srcdoc that holds %s', (_name, srcdoc) => {
    expect(saidOf(`<iframe srcdoc="${quoted(srcdoc)}"></iframe>`)).toEqual([])
  })

  it('is not said for a srcdoc that is empty, or has no value', () => {
    expect(saidOf('<iframe srcdoc=""></iframe>')).toEqual([])
    expect(saidOf('<iframe srcdoc></iframe>')).toEqual([])
    expect(saidOf('<iframe src="frame.html"></iframe>')).toEqual([])
  })

  it('is not said for a srcdoc on another element, or on an element that only has the name of a frame', () => {
    expect(saidOf('<div srcdoc="<script>a()</script>"></div>')).toEqual([])
    expect(saidOf('<object srcdoc="<script>a()</script>"></object>')).toEqual([])
    expect(saidOf('<frame srcdoc="<script>a()</script>">')).toEqual([])
    expect(saidOf('<svg><iframe srcdoc="<script>a()</script>"></iframe></svg>')).toEqual([])
  })

  it('reads the first srcdoc a tag writes, as a browser does', () => {
    expect(saidOf('<iframe srcdoc="<p>x</p>" srcdoc="<script>a()</script>"></iframe>')).toEqual([])
    expect(saidOf('<iframe srcdoc="<script>a()</script>" srcdoc="<p>x</p>"></iframe>')).toEqual([frame(4, 'script')])
  })
})

describe('an <object> and an <embed>', () => {
  it('are said once each, at the line of the tag, and the page is left exactly as it was', () => {
    expect(saidOf('<p>x</p>\n<object\n  type="image/svg+xml"\n  data="pic.svg"></object>\n<embed\n  src="pic.svg">')).toEqual([object(5), embed(8)])
  })

  it('are said for an <object> that holds text, which is shown in its place, and one that holds an <img>', () => {
    expect(saidOf('<object data="pic.svg"><span>shown in its place</span></object>')).toEqual([object(4)])
    expect(saidOf('<object data="pic.svg"><img src="pic.svg"></object>')).toEqual([object(4)])
  })

  it('are said in the order the page writes them, an <object> in an <object> included', () => {
    expect(saidOf('<embed src="a.svg">\n<object data="b.svg"><object data="c.svg"></object></object>\n<embed src="d.svg">')).toEqual([embed(4), object(5), object(5), embed(6)])
  })

  it('are said in capitals, with an address of any kind, and with attributes in any order', () => {
    expect(saidOf('<OBJECT DATA="pic.svg"></OBJECT><EMBED SRC="pic.svg">')).toEqual([object(4), embed(4)])
    expect(saidOf('<object type="application/pdf" data="https://cdn.example.com/a.pdf"></object>\n<embed src="/a.pdf" type="application/pdf">')).toEqual([object(4), embed(5)])
    expect(saidOf('<object data=a.svg></object><embed src=a.svg>')).toEqual([object(4), embed(4)])
  })

  it('are said inside a template, a table cell, a head and after </html>', () => {
    expect(saidOf('<template><object data="a.svg"></object><embed src="b.svg"></template>')).toEqual([object(4), embed(4)])
    expect(saidOf('<table><tbody><tr><td><object data="a.svg"></object></td></tr></tbody></table>')).toEqual([object(4)])
    expect(saidOf('</body></html>\n<embed src="a.svg">')).toEqual([embed(5)])
  })

  it('are said when an <embed> is written in an <svg>, which the parser takes out of it, and an <object> in a foreignObject, which is HTML', () => {
    expect(saidOf('<svg><embed src="a.svg"></svg>')).toEqual([embed(4)])
    expect(saidOf('<svg><foreignObject><object data="a.svg"></object></foreignObject></svg>')).toEqual([object(4)])
  })

  it.each([
    ['an <object> with no data', '<object type="text/html"></object>'],
    ['an <object> with an empty data', '<object data=""></object>'],
    ['an <object> with a data of blanks', '<object data="  \t\n"></object>'],
    ['an <object> with a src, which an <object> does not have', '<object src="a.svg"></object>'],
    ['an <embed> with no src', '<embed type="image/svg+xml">'],
    ['an <embed> with an empty src', '<embed src="">'],
    ['an <embed> with a src of blanks', '<embed src="  ">'],
    ['an <embed> with a data, which an <embed> does not have', '<embed data="a.svg">'],
    ['an <object> of an <svg>, which is no <object>', '<svg><object data="a.svg"></object></svg>'],
    ['a <param> of an <object>', '<object><param name="data" value="a.svg"></object>'],
    ['an <iframe>, an <img> and a <source>, which show the file', '<iframe src="pic.svg"></iframe><img src="pic.svg"><picture><source srcset="pic.svg"></picture>'],
    ['a <script>, a <link> and an <a>, which have a data or a src of no kind of object', '<script src="a.js"></script><a href="pic.svg">x</a><div data="a.svg"></div>']
  ])('are not said for %s', (_name, body) => {
    expect(saidOf(body)).toEqual([])
  })

  it('say a javascript: address in their own words as well, the one the page has always said, first', () => {
    const page = pageOf('<object data="javascript:a()"></object>\n<embed src="JavaScript:b()">')
    expect(fitPage(page, 'index.html').findings).toEqual([
      warning('index.html', words.pageJavascriptAddress(4, 'object', 'data')),
      object(4),
      warning('index.html', words.pageJavascriptAddress(5, 'embed', 'src')),
      embed(5)
    ])
  })
})

describe('what is said of a frame, an object and an embed, with the rest of a page', () => {
  const PAGE = `${HEAD}<iframe srcdoc="&lt;script&gt;a()&lt;/script&gt;"></iframe>\n<object data="pic.svg"></object>\n<embed src="pic.svg">\n<template><iframe srcdoc="&lt;p onclick=&quot;b()&quot;&gt;"></iframe></template>\n<svg><script>c()</script></svg>\n<script>d()</script>\n<button onclick="e()">e</button>\n</body></html>\n`

  it('moves the script and the handler into their files as it always did, and says each once, in the order the page writes them', () => {
    const fitted = fitPage(PAGE, 'index.html')
    const inline = fitted.files.find((file) => file.path.includes('.inline.'))
    const handlers = fitted.files.find((file) => file.path.includes('.handlers.'))
    expect(fitted.files).toHaveLength(2)
    expect(inline?.text).toBe('d()')
    expect(handlers?.text).toContain('e()')
    expect(fitted.text).toContain('<iframe srcdoc="&lt;script&gt;a()&lt;/script&gt;"></iframe>')
    expect(fitted.text).toContain('<template><iframe srcdoc="&lt;p onclick=&quot;b()&quot;&gt;"></iframe></template>')
    expect(fitted.text).toContain('<object data="pic.svg"></object>')
    expect(fitted.findings).toEqual([frame(4, 'script'), object(5), embed(6), frame(7, 'handler'), warning('index.html', words.pageSvgScript(8)), hint('index.html', words.pageHandlersMoved(1, handlers?.path ?? ''))])
  })

  it('gives a second pass over its result the same bytes and the same warnings', () => {
    const first = fitPage(PAGE, 'index.html')
    const second = fitPage(first.text, 'index.html')
    expect(second.text).toBe(first.text)
    expect(second.files).toEqual([])
    expect(second.findings.filter((finding) => finding.level === 'warning')).toEqual([frame(4, 'script'), object(5), embed(6), frame(7, 'handler'), warning('index.html', words.pageSvgScript(8))])
  })

  it('is left alone, with the rest of the page, when the page\'s <base> points outside the site, which says so in its own words', () => {
    const page = `<!doctype html>\n<html><head><base href="https://cdn.example.com/app/"></head><body>\n<iframe srcdoc="&lt;script&gt;a()&lt;/script&gt;"></iframe>\n<object data="pic.svg"></object>\n<embed src="pic.svg">\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toBe(page)
    expect(fitted.files).toEqual([])
    expect(fitted.findings).toEqual([warning('index.html', words.pageBaseOutside(2, 'https://cdn.example.com/app/'))])
  })
})

describe('what readSrcdoc gives for the page written in a srcdoc', () => {
  it('is whether it holds a script with text and whether it holds an on...= attribute', () => {
    expect(readSrcdoc('<p>x</p>')).toEqual({ script: false, handler: false })
    expect(readSrcdoc('<script>a()</script>')).toEqual({ script: true, handler: false })
    expect(readSrcdoc('<p onclick="a()">x</p>')).toEqual({ script: false, handler: true })
    expect(readSrcdoc('<body onload="a()"><script type="module">b()</script>')).toEqual({ script: true, handler: true })
    expect(readSrcdoc('')).toEqual({ script: false, handler: false })
  })
})
