// fitPage and an `on...=` attribute inside a `<template>`: the content of a template is inert, and a script that copies it into the page makes a copy that carries the
// marker, so the attribute is taken as any element's is, and the early file, which stands in the head like any page's, sets its row for the copy (`page-early.test.ts` holds
// that). One in a template that declares a shadow root is the exception: no script copies that template, so it is said, one warning for each attribute, and left where it is
// written.
import { describe, expect, it } from 'vitest'
import { earlyFile } from '../src/bundle/page-early.ts'
import { markerOf } from '../src/bundle/page-handlers.ts'
import { fitPage } from '../src/bundle/page.ts'
import { readPage } from '../src/bundle/page-read.ts'
import { hint, warning } from '../src/findings.ts'
import * as words from '../src/words.ts'

const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
/** The head of a page that has the link already, so that `fitPage` writes nothing into it and the line of everything below is the one the text shows. */
const HEAD = `<!doctype html>\n<html><head><title>t</title>${LINK}</head>\n<body>\n`
/** What a declared shadow root is said in: one warning for each attribute. */
const said = (line: number, element: string, attribute: string): ReturnType<typeof warning> => warning('index.html', words.pageShadowHandler(line, element, attribute))
const tag = (name: string): string => `<script src="./${name}"></script>`
/** The marker attribute an element gets that held this one row. */
const MARKED = (event: string, code: string): string => `data-orivon-on="${markerOf([{ event, window: false, code }])}"`
/** A row as the file holds it. */
const held = (event: string, code: string): { marker: string, event: string, window: false, code: string } => ({ marker: markerOf([{ event, window: false, code }]), event, window: false, code })
type Fitted = ReturnType<typeof fitPage>
const fileOf = (fitted: Fitted): string => fitted.files.find((file) => file.path.includes('.early.'))?.path ?? ''
const textOf = (fitted: Fitted): string => fitted.files.find((file) => file.path.includes('.early.'))?.text ?? ''
const nameOf = (fitted: Fitted): string => fileOf(fitted).split('/').at(-1) ?? ''
/** The two hints a page whose rows are `inside` of its `all` in templates is given: the early file, and how many of the rows are in a template. */
const hints = (fitted: Fitted, all: number, inside: number): ReturnType<typeof hint>[] => [hint('index.html', words.pageEarlyMoved(all, fileOf(fitted))), hint('index.html', words.pageTemplateRows(inside))]

/** The text of one row of the early file: the line the file holds for a marker's row. */
const rowLine = (event: string, code: string): string => `[${JSON.stringify(markerOf([{ event, window: false, code }]))}, "${event}", false, function (event) {\n${code}\n    }]`

describe('an on... attribute inside a <template>', () => {
  it('is taken as any element\'s is: out of its tag, the marker in, its row in the early file that stands at the end of the head, and the hint says how many of the rows are in a template', () => {
    const page = `${HEAD}<template id="row">\n  <li>\n    <button onclick="pick(this)">pick</button>\n    <img src="a.png"\n         onerror="this.src='b.png'">\n  </li>\n</template>\n<ul id="list"></ul>\n<script src="app.js"></script>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toBe(page
      .replace('</head>', `${tag(nameOf(fitted))}</head>`)
      .replace('<button onclick="pick(this)">', `<button ${MARKED('click', 'pick(this)')}>`)
      .replace('<img src="a.png"\n         onerror="this.src=\'b.png\'">', `<img src="a.png" ${MARKED('error', "this.src='b.png'")}>`))
    expect(fitted.files.map((file) => file.path)).toEqual([fileOf(fitted)])
    expect(textOf(fitted)).toBe(earlyFile('index.html', [held('click', 'pick(this)'), held('error', "this.src='b.png'")]))
    expect(fitted.findings).toEqual(hints(fitted, 2, 2))
  })

  it('is taken for the page that has no head and no link, which gets the link and the early file where its head ends, and nothing at the end of the body', () => {
    const page = '<template id="row"><li><button onclick="pick(this)">pick</button><img src="a.png" onerror="this.src=\'b.png\'"></li></template>\n<ul id="list"></ul><script src="app.js"></script>'
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toBe(page
      .replace('<button onclick="pick(this)">', `<button ${MARKED('click', 'pick(this)')}>`)
      .replace(' onerror="this.src=\'b.png\'"', ` ${MARKED('error', "this.src='b.png'")}`)
      .replace('<ul id="list">', `${LINK}\n${tag(nameOf(fitted))}\n<ul id="list">`))
    expect(fitted.files).toHaveLength(1)
    expect(fitted.findings).toEqual(hints(fitted, 2, 2))
    const again = fitPage(fitted.text, 'index.html')
    expect(again.text).toBe(fitted.text)
    expect(again.findings).toEqual([])
  })

  it('has the early file stand at the end of the head whichever template holds the rows: nothing is written beside a template, or inside it', () => {
    const page = `${HEAD}<template id="none"><i>x</i></template>\n<template id="first"><b onclick="x()">b</b></template>\n<template id="second"><u onclick="y()">c</u></template>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toBe(page
      .replace('</head>', `${tag(nameOf(fitted))}</head>`)
      .replace('<b onclick="x()">', `<b ${MARKED('click', 'x()')}>`)
      .replace('<u onclick="y()">', `<u ${MARKED('click', 'y()')}>`))
    expect(fitted.findings).toEqual(hints(fitted, 2, 2))
  })

  it('gives a second pass over its result the same bytes and nothing to say, since nothing is left to move', () => {
    const page = `${HEAD}<template><button onclick="a()">a</button><b onmouseover="b()">b</b></template>\n</body></html>\n`
    const first = fitPage(page, 'index.html')
    const second = fitPage(first.text, 'index.html')
    expect(first.findings).toEqual(hints(first, 2, 2))
    expect(second.text).toBe(first.text)
    expect(second.findings).toEqual([])
    expect(second.files).toEqual([])
  })

  it('has the rows of the elements of the page first and the templates\' after, in the order the templates hold them, a nested template\'s after the element that holds it', () => {
    const page = `${HEAD}<button onclick="first()">f</button>\n<template><div>\n<template><b onclick="a()"></b></template>\n<i onkeydown="b()"></i></div></template>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toBe(page
      .replace('</head>', `${tag(nameOf(fitted))}</head>`)
      .replace('<button onclick="first()">', `<button ${MARKED('click', 'first()')}>`)
      .replace('<b onclick="a()">', `<b ${MARKED('click', 'a()')}>`)
      .replace('<i onkeydown="b()">', `<i ${MARKED('keydown', 'b()')}>`))
    expect(textOf(fitted)).toBe(earlyFile('index.html', [held('click', 'first()'), held('click', 'a()'), held('keydown', 'b()')]))
    expect(fitted.findings).toEqual(hints(fitted, 3, 2))
  })

  it('has one file, ahead of the page\'s body, when the first row is in a nested template, before the first element of the page that holds one, or after it', () => {
    const nested = `${HEAD}<template><div>\n<template><b onclick="a()"></b></template>\n<i onkeydown="b()"></i></div></template>\n</body></html>\n`
    const inside = fitPage(nested, 'index.html')
    expect(inside.text).toBe(nested
      .replace('</head>', `${tag(nameOf(inside))}</head>`)
      .replace('<b onclick="a()">', `<b ${MARKED('click', 'a()')}>`)
      .replace('<i onkeydown="b()">', `<i ${MARKED('keydown', 'b()')}>`))
    const before = `${HEAD}<p onclick="p()">p</p>\n<template><b onclick="a()"></b></template>\n</body></html>\n`
    const first = fitPage(before, 'index.html')
    expect(first.text.indexOf(nameOf(first))).toBeLessThan(first.text.indexOf('<p '))
    expect(first.text.match(/\.early\./g)).toHaveLength(1)
    const after = `${HEAD}<template><b onclick="a()"></b></template>\n<p onclick="p()">p</p>\n</body></html>\n`
    const second = fitPage(after, 'index.html')
    expect(second.text.indexOf(nameOf(second))).toBeLessThan(second.text.indexOf('<template>'))
    expect(second.text.match(/\.early\./g)).toHaveLength(1)
    expect(textOf(second)).toContain(rowLine('click', 'p()'))
    expect(textOf(second)).toContain(rowLine('click', 'a()'))
  })

  it('keeps the early file in the head when the template is written after </body>, and writes nothing beside that template', () => {
    const page = `${HEAD}<p>x</p>\n</body>\n</html>\n<template><p onclick="late()">y</p></template>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toBe(page
      .replace('</head>', `${tag(nameOf(fitted))}</head>`)
      .replace('<p onclick="late()">', `<p ${MARKED('click', 'late()')}>`))
    expect(fitted.findings).toEqual(hints(fitted, 1, 1))
  })

  it('is taken once for an element the parser makes a copy of (a <b> that is still open when a <p> starts), which carries the marker the same: no second warning, nowhere', () => {
    const page = `${HEAD}<template><b onclick="x()"><p>text</b>more</template>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toContain(`<template><b ${MARKED('click', 'x()')}><p>text</b>more</template>`)
    expect(textOf(fitted).match(/\n {4}\["/g)).toHaveLength(1)
    expect(fitted.findings).toEqual(hints(fitted, 1, 1))
  })

  it('is taken on an element of foreign content in a template, an <svg onload> among them', () => {
    const page = `${HEAD}<template><svg onload="init()"><circle onclick="c()"/></svg></template>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toContain(`<template><svg ${MARKED('load', 'init()')}><circle ${MARKED('click', 'c()')}/></svg></template>`)
    expect(textOf(fitted)).toContain(rowLine('load', 'init()'))
    expect(textOf(fitted)).toContain(rowLine('click', 'c()'))
    expect(fitted.findings).toEqual(hints(fitted, 2, 2))
  })

  it('is taken for each name of an event the page knows, in any case it is written, and for none that is blank or no event', () => {
    const page = `${HEAD}<template><b ONCLICK="a()" onclick="b()" onfoo="c()" onclick2="d()" data-onclick="e()" onkeyup=" " onblur=""></b></template>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toContain(`<template><b onclick="b()" onfoo="c()" onclick2="d()" data-onclick="e()" onkeyup=" " onblur="" ${MARKED('click', 'a()')}></b></template>`)
    expect(textOf(fitted)).toContain(rowLine('click', 'a()'))
    expect(textOf(fitted).match(/\n {4}\["/g)).toHaveLength(1)
    const none = `${HEAD}<template><b onfoo="c()" onkeyup="  \n " onblur=""></b></template>\n</body></html>\n`
    const left = fitPage(none, 'index.html')
    expect(left.findings).toEqual([])
    expect(left.files).toEqual([])
    expect(left.text).toBe(none)
  })

  it('is moved with the rest of the page, whose handlers get the same early file, and the template\'s come last in it', () => {
    const page = `${HEAD}<img src="a.png" onerror="e()"><button onclick="c()">c</button>\n<template><button onclick="inTemplate()">t</button></template>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files).toHaveLength(1)
    expect(textOf(fitted)).toBe(earlyFile('index.html', [held('error', 'e()'), held('click', 'c()'), held('click', 'inTemplate()')]))
    expect(fitted.text).toContain(`<template><button ${MARKED('click', 'inTemplate()')}>t</button></template>`)
    expect(fitted.text).not.toContain('onclick')
    expect(fitted.findings).toEqual(hints(fitted, 3, 1))
  })

  it('gives an element of the page and one in a template that hold the same row the same marker, and the file holds that row once: a copy is told by what it carries', () => {
    const page = `${HEAD}<button onclick="same()">a</button>\n<template><button onclick="same()">b</button></template>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text.match(/data-orivon-on="([0-9a-f]{16})"/g)).toHaveLength(2)
    expect(new Set(fitted.text.match(/data-orivon-on="[0-9a-f]{16}"/g)).size).toBe(1)
    expect(textOf(fitted)).toBe(earlyFile('index.html', [held('click', 'same()')]))
    expect(fitted.findings).toEqual(hints(fitted, 2, 1))
  })

  it('is left alone, with the rest of the page, when the page\'s <base> points outside the site, which says so in its own words', () => {
    const page = `<!doctype html>\n<html><head><base href="https://cdn.example.com/app/"></head><body>\n<template><b onclick="a()"></b></template></body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toBe(page)
    expect(fitted.findings).toEqual([warning('index.html', words.pageBaseOutside(2, 'https://cdn.example.com/app/'))])
  })
})

describe('where the early file stands, whatever holds a template, as the parser reads the page', () => {
  /**
   * Each place a template can be written that was tried: the markup around it. The template holds a button with a handler. The tag stands where the head ends, never beside
   * the template, so what holds the template (a table, a select, a foreign element) is no place the tag could be misread in.
   */
  const PLACES: ReadonlyArray<readonly [string, (template: string) => string]> = [
    ['the body', (t) => `<!doctype html>\n<html><head></head><body>\n${t}\n</body></html>\n`],
    ['the head', (t) => `<!doctype html>\n<html><head>\n${t}\n</head><body></body></html>\n`],
    ['a page that has no html, head or body', (t) => `${t}\n<p>x</p>`],
    ['after </body>', (t) => `<!doctype html>\n<html><head></head><body></body>\n${t}\n</html>\n`],
    ['after </html>', (t) => `<!doctype html>\n<html><head></head><body></body></html>\n${t}\n`],
    ['between </head> and <body>', (t) => `<!doctype html>\n<html><head></head>\n${t}\n<body></body></html>\n`],
    ['a table', (t) => `<table>\n${t}\n</table>`],
    ['a table body', (t) => `<table><tbody>\n${t}\n</tbody></table>`],
    ['a table row', (t) => `<table><tr>\n${t}\n</tr></table>`],
    ['a table cell', (t) => `<table><tr><td>\n${t}\n</td></tr></table>`],
    ['a table caption', (t) => `<table><caption>\n${t}\n</caption></table>`],
    ['a column group', (t) => `<table><colgroup>\n${t}\n</colgroup></table>`],
    ['a select', (t) => `<select>\n${t}\n</select>`],
    ['a select group', (t) => `<select><optgroup>\n${t}\n</optgroup></select>`],
    ['a paragraph', (t) => `<p>\n${t}\n</p>`],
    ['a list', (t) => `<ul>\n${t}\n</ul>`],
    ['a button', (t) => `<button>\n${t}\n</button>`],
    ['a link', (t) => `<a href="a.html">\n${t}\n</a>`],
    ['a form', (t) => `<form>\n${t}\n</form>`],
    ['a details', (t) => `<details>\n${t}\n</details>`],
    ['text a table foster-parents', (t) => `<table>text\n${t}\n</table>`],
    ['an element a table foster-parents', (t) => `<table><div>\n${t}\n</div></table>`],
    ['the html of an <svg><foreignObject>', (t) => `<svg><foreignObject>\n${t}\n</foreignObject></svg>`],
    ['the title of an <svg>', (t) => `<svg><title>\n${t}\n</title></svg>`],
    ['the html of a <math><annotation-xml>', (t) => `<math><annotation-xml encoding="text/html">\n${t}\n</annotation-xml></math>`],
    ['a <math><mi>', (t) => `<math><mi>\n${t}\n</mi></math>`]
  ]
  /** The scripts of the early file the parser reads in the page's own HTML (not in a template, not in foreign content). */
  const earlyScripts = (text: string): string[] => readPage(text).elements
    .filter((element) => element.html && element.name === 'script' && (element.attrs.get('src') ?? '').includes('.early.'))
    .map((element) => element.attrs.get('src') ?? '')

  it.each(PLACES)('has one tag of the early file, a script the parser reads in the own HTML of the page, when the template is in %s', (_place, around) => {
    const fitted = fitPage(around('<template id="t"><b onclick="x()">t</b></template>'), 'index.html')
    expect(fitted.findings.filter((finding) => finding.level === 'warning')).toEqual([])
    expect(earlyScripts(fitted.text)).toHaveLength(1)
    const read = readPage(fitted.text)
    const bold = read.templated.find((element) => element.name === 'b')
    expect(bold?.attrs.get('data-orivon-on')).toBe(markerOf([{ event: 'click', window: false, code: 'x()' }]))
    expect(bold?.attrs.has('onclick')).toBe(false)
    expect(fitted.files.filter((file) => file.path.includes('.early.'))).toHaveLength(1)
  })

  it('has one tag, read in the own HTML of the page, when the handler is in a template in a template, whatever holds the outer one', () => {
    const fitted = fitPage('<table><tbody>\n<template><tr><td><template><b onclick="x()">t</b></template></td></tr></template>\n</tbody></table>', 'index.html')
    expect(earlyScripts(fitted.text)).toHaveLength(1)
    expect(fitted.files).toHaveLength(1)
  })
})

describe('an on... attribute inside a <template> that declares a shadow root', () => {
  it('is said once for each attribute, at the line it is written on, and the page is left exactly as it was: no script copies such a template, the browser reads it into a tree', () => {
    const page = `${HEAD}<div id="host"><template shadowrootmode="open">\n  <li>\n    <button onclick="pick(this)">pick</button>\n    <img src="a.png"\n         onerror="this.src='b.png'">\n  </li>\n</template></div>\n<ul id="list"></ul>\n<script src="app.js"></script>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual([said(6, 'button', 'onclick'), said(8, 'img', 'onerror')])
    expect(fitted.text).toBe(page)
    expect(fitted.files).toEqual([])
  })

  it.each(['open', 'closed', 'OPEN', 'Closed'])('is the template\'s with shadowrootmode "%s", in any case', (mode) => {
    const page = `${HEAD}<div><template shadowrootmode="${mode}"><b onclick="a()">x</b></template></div>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual([said(4, 'b', 'onclick')])
    expect(fitted.text).toBe(page)
  })

  it.each(['none', '', 'shadow', 'opened'])('is not the template\'s when shadowrootmode is "%s": the parser makes no tree of it, so it is a template like any other and its handlers are moved', (mode) => {
    const page = `${HEAD}<div><template shadowrootmode="${mode}"><b onclick="a()">x</b></template></div>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual(hints(fitted, 1, 1))
    expect(fitted.text).toContain(`<b ${MARKED('click', 'a()')}>x</b>`)
  })

  it('is the case of a template that holds the element, however deep: a plain template in a declared one is declared too, and a declared template in a plain one declares its own content only', () => {
    const inner = `${HEAD}<template><div>\n<template shadowrootmode="open"><b onclick="a()"></b></template>\n<i onkeydown="b()"></i></div></template>\n</body></html>\n`
    const fitted = fitPage(inner, 'index.html')
    expect(fitted.findings.filter((finding) => finding.level === 'warning')).toEqual([said(5, 'b', 'onclick')])
    expect(fitted.text).toContain('<template shadowrootmode="open"><b onclick="a()"></b></template>')
    expect(fitted.text).toContain(`<i ${MARKED('keydown', 'b()')}></i>`)
    const outer = `${HEAD}<template shadowrootmode="closed"><div>\n<template><b onclick="a()"></b></template>\n<i onkeydown="b()"></i></div></template>\n</body></html>\n`
    const all = fitPage(outer, 'index.html')
    expect(all.findings).toEqual([said(5, 'b', 'onclick'), said(6, 'i', 'onkeydown')])
    expect(all.text).toBe(outer)
    expect(all.files).toEqual([])
  })

  it('is said for the page with no head and no link, which gets the link and nothing else, and said again, in the same words, by a second pass', () => {
    const page = '<div><template shadowrootmode="open"><li><button onclick="pick(this)">pick</button><img src="a.png" onerror="this.src=\'b.png\'"></li></template></div>\n<ul id="list"></ul><script src="app.js"></script>'
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual([said(1, 'button', 'onclick'), said(1, 'img', 'onerror')])
    expect(fitted.text).toBe(`${LINK}${page}`)
    expect(fitted.text).not.toContain('data-orivon-on')
    expect(fitted.files).toEqual([])
    const again = fitPage(fitted.text, 'index.html')
    expect(again.text).toBe(fitted.text)
    expect(again.findings).toEqual(fitted.findings)
  })

  it('names the line of the text it is given, as every warning does: the link a first pass wrote on a line of its own above the template moves it down one in the second', () => {
    const page = '<!doctype html>\n<html>\n<head>\n  <title>t</title>\n</head>\n<body>\n<div><template shadowrootmode="open"><b onclick="x()"></b></template></div>\n</body>\n</html>\n'
    const first = fitPage(page, 'index.html')
    const second = fitPage(first.text, 'index.html')
    expect(first.findings).toEqual([said(7, 'b', 'onclick')])
    expect(second.text).toBe(first.text)
    expect(second.findings).toEqual([said(8, 'b', 'onclick')])
  })

  it('leaves a page whose only handlers are in such templates with no early file and no marker', () => {
    const page = `${HEAD}<div><template shadowrootmode="open"><img src="a.png" onerror="e()"><button onclick="c()">c</button></template></div>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files).toEqual([])
    expect(fitted.text).toBe(page)
    expect(fitted.findings).toEqual([said(4, 'img', 'onerror'), said(4, 'button', 'onclick')])
  })

  it('moves the handlers of the rest of the page, and says the declared ones apart, before the hints of the files', () => {
    const page = `${HEAD}<img src="a.png" onerror="e()"><button onclick="c()">c</button>\n<div><template shadowrootmode="open"><button onclick="inTree()">t</button></template></div>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(textOf(fitted)).not.toContain('inTree')
    expect(textOf(fitted)).toContain('c()')
    expect(fitted.text).toContain('<template shadowrootmode="open"><button onclick="inTree()">t</button></template>')
    expect(fitted.findings).toEqual([said(5, 'button', 'onclick'), hint('index.html', words.pageEarlyMoved(2, fileOf(fitted)))])
  })

  it('has an attribute on the template tag itself that belongs to the element the browser makes, moved as any element\'s is, and no warning for it', () => {
    const page = `${HEAD}<div><template shadowrootmode="open" onclick="own()"><b>x</b></template></div>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings.filter((finding) => finding.level === 'warning')).toEqual([])
    expect(fitted.text).toContain(`<template shadowrootmode="open" ${MARKED('click', 'own()')}>`)
  })
})

describe('an on... attribute on the <template> tag itself', () => {
  it('belongs to an element of the page, not to its content: it is moved as any element\'s is, and no template warning is said', () => {
    const page = `${HEAD}<template id="t" onclick="own()"><b>x</b></template>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    const early = fitted.files.find((file) => file.path.includes('.early.'))
    expect(fitted.files).toHaveLength(1)
    expect(early?.text).toContain('own()')
    expect(fitted.text).toContain(`<template id="t" ${MARKED('click', 'own()')}><b>x</b></template>`)
    expect(fitted.text).not.toContain('onclick')
    expect(fitted.findings).toEqual([hint('index.html', words.pageEarlyMoved(1, early?.path ?? ''))])
  })
})

describe('what readPage gives for the content of templates', () => {
  it('lists the elements a template holds apart from the elements of the page, so no reader of the elements sees them', () => {
    const text = '<template><li><b onclick="a()">x</b><template><i></i></template></li></template><p><template onclick="o()"><em></em></template></p><script src="a.js"></script>'
    const read = readPage(text)
    expect(read.elements.filter((element) => element.html).map((element) => element.name)).toEqual(['html', 'head', 'template', 'body', 'p', 'template', 'script'])
    expect(read.templated.map((element) => element.name)).toEqual(['li', 'b', 'template', 'i', 'em'])
    const bold = read.templated.find((element) => element.name === 'b')
    expect(bold?.attrs.get('onclick')).toBe('a()')
    expect(text.slice(bold?.spans.get('onclick')?.start, bold?.spans.get('onclick')?.end)).toBe('onclick="a()"')
    expect(read.lineAt(bold?.open?.start ?? 0)).toBe(1)
  })

  it('lists nothing for a page with no template', () => {
    expect(readPage('<p onclick="a()">x</p>').templated).toEqual([])
  })

  it('says of each element a template holds whether it, or a template that holds it, declares a shadow root', () => {
    const text = '<template id="a"><li><template id="b"><i></i></template></li></template><div><template shadowrootmode="open" id="c"><p></p><template id="d"><u></u></template></template></div><template id="e"><s></s></template>'
    const read = readPage(text)
    const byName = (name: string): ReturnType<typeof readPage>['templated'][number] | undefined => read.templated.find((element) => element.name === name)
    expect(byName('li')?.declared).toBe(false)
    expect(byName('i')?.declared).toBe(false)
    expect(byName('s')?.declared).toBe(false)
    expect(byName('p')?.declared).toBe(true)
    expect(byName('u')?.declared).toBe(true)
  })

  it('reads the keyword of shadowrootmode as a browser does: open and closed in any case, and no other value', () => {
    const modes = ['open', 'closed', 'OPEN', 'Closed', 'none', '', 'opened']
    const text = modes.map((mode, at) => `<div><template shadowrootmode="${mode}"><b id="b${String(at)}"></b></template></div>`).join('')
    const read = readPage(text)
    expect(modes.map((_, at) => read.templated.find((element) => element.attrs.get('id') === `b${String(at)}`)?.declared)).toEqual([true, true, true, true, false, false, false])
  })
})
