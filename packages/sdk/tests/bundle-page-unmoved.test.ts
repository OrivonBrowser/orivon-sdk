// fitPage and the scripts that nothing moves and the policy of a registered site refuses: the text of a script of an inline `<svg>`, a script with text inside a `<template>`,
// and a script whose address is a `data:` address. Each is said once, as a warning at the line of its start tag, and the page is left exactly as it was.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { readPage } from '../src/bundle/page-read.ts'
import { hint, warning } from '../src/findings.ts'
import type { Finding } from '../src/findings.ts'
import * as words from '../src/words.ts'

const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
/** The head of a page that has the link already, so that `fitPage` writes nothing into it and the first line of what follows is line 4. */
const HEAD = `<!doctype html>\n<html><head><title>t</title>${LINK}</head>\n<body>\n`
const inSvg = (line: number): Finding => warning('index.html', words.pageSvgScript(line))
const inTemplate = (line: number, address = 'src'): Finding => warning('index.html', words.pageTemplateScript(line, address))
const data = (line: number, attribute = 'src'): Finding => warning('index.html', words.pageDataScript(line, attribute))
const pageOf = (body: string): string => `${HEAD}${body}\n</body></html>\n`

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

describe('the text of a script of an inline <svg>', () => {
  it('is said once, at the line of the script\'s start tag, and the page is left exactly as it was', () => {
    expect(saidOf('<svg width="4" height="4">\n  <script>\n    siteMark(\'x\')\n  </script>\n</svg>\n<p>x</p>')).toEqual([inSvg(5)])
  })

  it.each([
    ['a classic script with no type', '<svg><script>a()</script></svg>'],
    ['a type that is JavaScript', '<svg><script type="text/javascript">a()</script></svg>'],
    ['a module', '<svg><script type="module">a()</script></svg>'],
    ['a type in capitals', '<svg><script type=" TEXT/JAVASCRIPT ">a()</script></svg>'],
    ['text in a CDATA section', '<svg><script><![CDATA[a()]]></script></svg>'],
    ['a script of a group', '<svg><g><script>a()</script></g></svg>'],
    ['a script deep in groups', '<svg><g><g><script>a()</script></g></g></svg>']
  ])('is said for %s', (_name, body) => {
    expect(saidOf(body)).toEqual([inSvg(4)])
  })

  it('is said for each script, on the line each is written', () => {
    expect(saidOf('<svg><script>a()</script></svg>\n<svg><script>b()</script>\n<script>c()</script></svg>')).toEqual([inSvg(4), inSvg(5), inSvg(6)])
  })

  it.each([
    ['an href', '<svg><script href="a.js"></script></svg>'],
    ['an href, and text the browser does not run', '<svg><script href="a.js">a()</script></svg>'],
    ['an xlink:href', '<svg><script xlink:href="a.js"></script></svg>'],
    ['an href of another host, which is no rule of this one', '<svg><script href="https://cdn.example.com/a.js"></script></svg>'],
    ['a type that is a block of data', '<svg><script type="application/json">{"a":1}</script></svg>'],
    ['a type that is an import map', '<svg><script type="importmap">{"imports":{}}</script></svg>'],
    ['no text', '<svg><script></script></svg>'],
    ['text of blanks only', '<svg><script> \t\n </script></svg>'],
    ['a comment and nothing else', '<svg><script><!-- a() --></script></svg>'],
    ['an element and nothing else', '<svg><script><circle/></script></svg>']
  ])('is not said for %s', (_name, body) => {
    expect(saidOf(body)).toEqual([])
  })

  it('is no script of an svg when the parser puts it in HTML, as inside a foreignObject: that one is moved into a file as any script of HTML is', () => {
    const fitted = fitPage(pageOf('<svg><foreignObject><script>a()</script></foreignObject></svg>'), 'index.html')
    expect(fitted.files).toHaveLength(1)
    expect(fitted.findings).toEqual([])
  })
})

describe('a script with text inside a <template>', () => {
  it('is said once, at the line of its start tag, and stays where it is written', () => {
    expect(saidOf('<template id="t">\n  <p>x</p>\n  <script>\n    siteMark(\'w\')\n  </script>\n</template>')).toEqual([inTemplate(6)])
  })

  it.each([
    ['a classic script', '<template><script>a()</script></template>'],
    ['a module', '<template><script type="module">a()</script></template>'],
    ['a script in an element of the template', '<template><div><script>a()</script></div></template>'],
    ['a script in a template in a table', '<table><tbody><template><tr><td><script>a()</script></td></tr></template></tbody></table>'],
    ['a template nested in a template', '<template><template><script>a()</script></template></template>']
  ])('is said for %s', (_name, body) => {
    const page = pageOf(body)
    expect(fitPage(page, 'index.html').findings).toEqual([inTemplate(4)])
    expect(fitPage(page, 'index.html').text).toBe(page)
  })

  it('is said for a template written after </body> and </html>, and the page is left as it was', () => {
    const page = pageOf('</body></html>\n<template><script>a()</script></template>')
    expect(fitPage(page, 'index.html')).toEqual({ text: page, files: [], findings: [inTemplate(5)] })
  })

  it('is said for a script of an svg in a template once, by the template\'s sentence, which names the href', () => {
    expect(saidOf('<template><svg><script>a()</script></svg></template>')).toEqual([inTemplate(4, 'href')])
  })

  it('is said for each script of nested templates, in the order the page writes them', () => {
    expect(saidOf('<template><script>a()</script>\n<template><script>b()</script></template>\n<script>c()</script></template>')).toEqual([inTemplate(4), inTemplate(5), inTemplate(6)])
  })

  it.each([
    ['a src', '<template><script src="a.js"></script></template>'],
    ['a src, and text the browser does not run', '<template><script src="a.js">a()</script></template>'],
    ['an href of an svg script', '<template><svg><script href="a.js"></script></svg></template>'],
    ['an xlink:href of an svg script', '<template><svg><script xlink:href="a.js"></script></svg></template>'],
    ['a type that is a block of data', '<template><script type="application/json">{"a":1}</script></template>'],
    ['an import map, which is inert until it is copied and which has its own rule', '<template><script type="importmap">{"imports":{}}</script></template>'],
    ['speculation rules', '<template><script type="speculationrules">{}</script></template>'],
    ['no text', '<template><script></script></template>'],
    ['text of blanks only', '<template><script> \n\t </script></template>']
  ])('is not said for %s', (_name, body) => {
    expect(saidOf(body)).toEqual([])
  })
})

describe('a script whose address is a data: address', () => {
  it('is said once, at the line of its start tag, and the page is left exactly as it was', () => {
    expect(saidOf('<p>x</p>\n<script\n  src="data:text/javascript,siteMark(\'z\')"></script>')).toEqual([data(5)])
  })

  it.each([
    ['a classic script', 'data:text/javascript,a()'],
    ['capitals', 'DATA:text/javascript,a()'],
    ['mixed case', 'DaTa:text/javascript;base64,YSgp'],
    ['leading blanks', '   \n data:text/javascript,a()'],
    ['leading control characters', '\u0001\u001f data:text/javascript,a()'],
    ['a tab and a line break inside the scheme, which a URL parser takes out', 'da\tta\n:text/javascript,a()'],
    ['nothing after the scheme', 'data:']
  ])('is said for %s', (_name, address) => {
    expect(saidOf(`<script src="${address}"></script>`)).toEqual([data(4)])
  })

  it('is said for a module', () => {
    expect(saidOf('<script type="module" src="data:text/javascript,a()"></script>')).toEqual([data(4)])
  })

  it('is said for the href and the xlink:href of an svg script, with the attribute the page wrote', () => {
    expect(saidOf('<svg><script href="data:text/javascript,a()"></script></svg>\n<svg><script xlink:href="data:text/javascript,b()"></script></svg>')).toEqual([data(4, 'href'), data(5, 'xlink:href')])
  })

  it('is said for the href of an svg script that also has text, which the browser ignores', () => {
    expect(saidOf('<svg><script href="data:text/javascript,a()">b()</script></svg>')).toEqual([data(4, 'href')])
  })

  it('reads the href of an svg script before its xlink:href, as SVG 2 does: a file in the one and a data: address in the other is no data: script', () => {
    expect(saidOf('<svg><script href="a.js" xlink:href="data:text/javascript,a()"></script></svg>')).toEqual([])
    expect(saidOf('<svg><script xlink:href="a.js" href="data:text/javascript,a()"></script></svg>')).toEqual([data(4, 'href')])
  })

  it('is said inside a template as well, for a script of HTML and of an svg, and a template that holds a script with text and a data: address says the address', () => {
    expect(saidOf('<template><script src="data:text/javascript,a()"></script></template>\n<template><svg><script href="data:text/javascript,b()"></script></svg></template>')).toEqual([data(4), data(5, 'href')])
    expect(saidOf('<template><script src="data:text/javascript,a()">b()</script></template>')).toEqual([data(4)])
  })

  it.each([
    ['another host', 'https://cdn.example.com/a.js'],
    ['a blob: address', 'blob:https://site.example/1234'],
    ['a javascript: address', 'javascript:a()'],
    ['a file of the site', 'a.js'],
    ['a file of the site with data in its name', 'data/a.js'],
    ['a path that begins with the word', '/data:a'],
    ['another scheme that ends in the word', 'mydata:a'],
    ['the word with no colon', 'data'],
    ['an empty address', '']
  ])('is not said for %s', (_name, address) => {
    expect(saidOf(`<script src="${address}"></script>`)).toEqual([])
  })

  it.each([
    ['a block of data', '<script type="application/json" src="data:application/json,{}"></script>'],
    ['an import map', '<script type="importmap" src="data:application/json,{}"></script>'],
    ['a block of data of an svg', '<svg><script type="text/plain" href="data:text/plain,x"></script></svg>']
  ])('is not said for %s, which no browser runs', (_name, body) => {
    expect(saidOf(body)).toEqual([])
  })
})

describe('the three kinds together, and an ordinary script and handler beside them', () => {
  const PAGE = `${HEAD}<svg><script>a()</script></svg>\n<template><script>b()</script></template>\n<script src="data:text/javascript,c()"></script>\n<script>d()</script>\n<button onclick="e()">e</button>\n</body></html>\n`

  it('moves the script and the handler into their files as it always did, and says each of the three once, in the order the page writes them', () => {
    const fitted = fitPage(PAGE, 'index.html')
    const inline = fitted.files.find((file) => file.path.includes('.inline.'))
    const handlers = fitted.files.find((file) => file.path.includes('.handlers.'))
    expect(fitted.files).toHaveLength(2)
    expect(inline?.text).toBe('d()')
    expect(handlers?.text).toContain('e()')
    expect(fitted.text).toContain('<svg><script>a()</script></svg>')
    expect(fitted.text).toContain('<template><script>b()</script></template>')
    expect(fitted.text).toContain('<script src="data:text/javascript,c()"></script>')
    expect(fitted.text).not.toContain('d()')
    expect(fitted.findings).toEqual([inSvg(4), inTemplate(5), data(6), hint('index.html', words.pageHandlersMoved(1, handlers?.path ?? ''))])
  })

  it('gives a second pass over its result the same bytes and the same findings', () => {
    const first = fitPage(PAGE, 'index.html')
    const second = fitPage(first.text, 'index.html')
    expect(second.text).toBe(first.text)
    expect(second.files).toEqual([])
    expect(second.findings.filter((finding) => finding.level === 'warning')).toEqual([inSvg(4), inTemplate(5), data(6)])
  })

  it('is left alone, with the rest of the page, when the page\'s <base> points outside the site, which says so in its own words', () => {
    const page = `<!doctype html>\n<html><head><base href="https://cdn.example.com/app/"></head><body>\n<svg><script>a()</script></svg>\n<template><script>b()</script></template>\n<script src="data:text/javascript,c()"></script>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toBe(page)
    expect(fitted.files).toEqual([])
    expect(fitted.findings).toEqual([warning('index.html', words.pageBaseOutside(2, 'https://cdn.example.com/app/'))])
  })
})

describe('what readPage gives for the text of a script', () => {
  it('is the data of the text nodes of a script of HTML, of an svg and of a template, a CDATA section included, and nothing for an element that is no script', () => {
    const read = readPage('<script>a()</script><svg><script>b()</script><script><![CDATA[c()]]></script><script>d<circle/>e</script><script><!-- f --></script><g>g</g></svg><template><script>h()</script></template><p>p</p>')
    expect(read.elements.filter((element) => element.name === 'script').map((element) => element.text)).toEqual(['a()', 'b()', 'c()', 'de', ''])
    expect(read.templated.filter((element) => element.name === 'script').map((element) => element.text)).toEqual(['h()'])
    expect(read.elements.filter((element) => element.name === 'p' || element.name === 'g').map((element) => element.text)).toEqual([undefined, undefined])
  })
})
