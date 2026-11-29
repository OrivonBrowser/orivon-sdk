// fitPage and an `on...=` attribute inside a `<template>`: the content of a template is inert, and a script that copies it into the page makes a copy that holds the
// attribute, which Orivon refuses. Nothing moves it, so it is said, one warning for each attribute, and the page is left as it was.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { EARLY_EVENTS } from '../src/bundle/page-handlers.ts'
import { readPage } from '../src/bundle/page-read.ts'
import { hint, warning } from '../src/findings.ts'
import * as words from '../src/words.ts'

const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
/** The head of a page that has the link already, so that `fitPage` writes nothing into it and the line of everything below is the one the text shows. */
const HEAD = `<!doctype html>\n<html><head><title>t</title>${LINK}</head>\n<body>\n`
const said = (line: number, element: string, attribute: string): ReturnType<typeof warning> => warning('index.html', words.pageTemplateHandler(line, element, attribute))

describe('an on... attribute inside a <template>', () => {
  it('is said once for each attribute, at the line it is written on, and the page is left exactly as it was', () => {
    const page = `${HEAD}<template id="row">\n  <li>\n    <button onclick="pick(this)">pick</button>\n    <img src="a.png"\n         onerror="this.src='b.png'">\n  </li>\n</template>\n<ul id="list"></ul>\n<script src="app.js"></script>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual([said(6, 'button', 'onclick'), said(8, 'img', 'onerror')])
    expect(fitted.text).toBe(page)
    expect(fitted.files).toEqual([])
  })

  it('is said for the page that has no head and no link, which gets the link and nothing else', () => {
    const page = '<template id="row"><li><button onclick="pick(this)">pick</button><img src="a.png" onerror="this.src=\'b.png\'"></li></template>\n<ul id="list"></ul><script src="app.js"></script>'
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual([said(1, 'button', 'onclick'), said(1, 'img', 'onerror')])
    expect(fitted.text).toBe(page.replace('<ul id="list">', `${LINK}\n<ul id="list">`))
    expect(fitted.text).not.toContain('data-orivon-on')
    expect(fitted.files).toEqual([])
    const again = fitPage(fitted.text, 'index.html')
    expect(again.text).toBe(fitted.text)
    expect(again.findings).toEqual(fitted.findings)
  })

  it('gives a second pass over its result the same bytes and the same warnings', () => {
    const page = `${HEAD}<template><button onclick="a()">a</button><b onmouseover="b()">b</b></template>\n</body></html>\n`
    const first = fitPage(page, 'index.html')
    const second = fitPage(first.text, 'index.html')
    expect(second.text).toBe(first.text)
    expect(second.findings).toEqual(first.findings)
    expect(second.findings).toEqual([said(4, 'button', 'onclick'), said(4, 'b', 'onmouseover')])
  })

  it('names the line of the text it is given, as every warning does: the link a first pass wrote on a line of its own above the template moves it down one in the second', () => {
    const page = '<!doctype html>\n<html>\n<head>\n  <title>t</title>\n</head>\n<body>\n<template><b onclick="x()"></b></template>\n</body>\n</html>\n'
    const first = fitPage(page, 'index.html')
    const second = fitPage(first.text, 'index.html')
    expect(first.findings).toEqual([said(7, 'b', 'onclick')])
    expect(second.text).toBe(first.text)
    expect(second.findings).toEqual([said(8, 'b', 'onclick')])
  })

  it('is found in a template nested in a template, in the order the page writes them', () => {
    const page = `${HEAD}<template><div>\n<template><b onclick="a()"></b></template>\n<i onkeydown="b()"></i></div></template>\n</body></html>\n`
    expect(fitPage(page, 'index.html').findings).toEqual([said(5, 'b', 'onclick'), said(6, 'i', 'onkeydown')])
  })

  it('is found in a template in the head, in a template in a table, and in one written after </body> and </html>', () => {
    const inHead = '<!doctype html>\n<html><head><title>t</title>\n<template><meta onload="x()"></template>\n' + `${LINK}</head><body></body></html>\n`
    expect(fitPage(inHead, 'index.html').findings).toEqual([said(3, 'meta', 'onload')])
    const inTable = `${HEAD}<table><tbody>\n<template><tr onclick="open(this)"><td>x</td></tr></template>\n</tbody></table>\n</body></html>\n`
    expect(fitPage(inTable, 'index.html').findings).toEqual([said(5, 'tr', 'onclick')])
    const after = `${HEAD}<p>x</p>\n</body>\n</html>\n<template><p onclick="late()">y</p></template>\n`
    const fitted = fitPage(after, 'index.html')
    expect(fitted.findings).toEqual([said(7, 'p', 'onclick')])
    expect(fitted.text).toBe(after)
  })

  it('is found on an element of foreign content in a template, an <svg onload> among them', () => {
    const page = `${HEAD}<template><svg onload="init()"><circle onclick="c()"/></svg></template>\n</body></html>\n`
    expect(fitPage(page, 'index.html').findings).toEqual([said(4, 'svg', 'onload'), said(4, 'circle', 'onclick')])
  })

  it('is said for each name of an event the page knows, in any case it is written, and for none that is blank or no event', () => {
    const page = `${HEAD}<template><b ONCLICK="a()" onclick="b()" onfoo="c()" onclick2="d()" data-onclick="e()" onkeyup=" " onblur=""></b></template>\n</body></html>\n`
    expect(fitPage(page, 'index.html').findings).toEqual([said(4, 'b', 'onclick')])
    expect(fitPage(`${HEAD}<template><b onfoo="c()" onkeyup="  \n " onblur=""></b></template>\n</body></html>\n`, 'index.html').findings).toEqual([])
  })

  it('is said apart from the handlers of the rest of the page, which get their files, and the warning comes before the hints of the files', () => {
    const page = `${HEAD}<img src="a.png" onerror="e()"><button onclick="c()">c</button>\n<template><button onclick="inTemplate()">t</button></template>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    const early = fitted.files.find((file) => file.path.includes('.early.'))
    const handlers = fitted.files.find((file) => file.path.includes('.handlers.'))
    expect(fitted.files).toHaveLength(2)
    expect(early?.text).not.toContain('inTemplate')
    expect(handlers?.text).not.toContain('inTemplate')
    expect(handlers?.text).toContain('c()')
    expect(fitted.text).toContain('<template><button onclick="inTemplate()">t</button></template>')
    expect(fitted.text).not.toContain('onclick="c()"')
    expect(fitted.findings).toEqual([
      said(5, 'button', 'onclick'),
      hint('index.html', words.pageEarlyMoved(1, early?.path ?? '', EARLY_EVENTS)),
      hint('index.html', words.pageHandlersMoved(1, handlers?.path ?? ''))
    ])
  })

  it('leaves a page whose only handlers are in templates with no handlers file, no early file and no marker', () => {
    const page = `${HEAD}<template><img src="a.png" onerror="e()"><button onclick="c()">c</button></template>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files).toEqual([])
    expect(fitted.text).toBe(page)
    expect(fitted.findings).toEqual([said(4, 'img', 'onerror'), said(4, 'button', 'onclick')])
  })

  it('is left alone, with the rest of the page, when the page\'s <base> points outside the site, which says so in its own words', () => {
    const page = `<!doctype html>\n<html><head><base href="https://cdn.example.com/app/"></head><body>\n<template><b onclick="a()"></b></template></body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toBe(page)
    expect(fitted.findings).toEqual([warning('index.html', words.pageBaseOutside(2, 'https://cdn.example.com/app/'))])
  })
})

describe('an on... attribute on the <template> tag itself', () => {
  it('belongs to an element of the page, not to its content: it is moved as any element\'s is, and no template warning is said', () => {
    const page = `${HEAD}<template id="t" onclick="own()"><b>x</b></template>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    const handlers = fitted.files.find((file) => file.path.includes('.handlers.'))
    expect(fitted.files).toHaveLength(1)
    expect(handlers?.text).toContain('own()')
    expect(fitted.text).toContain('<template id="t" data-orivon-on="1"><b>x</b></template>')
    expect(fitted.text).not.toContain('onclick')
    expect(fitted.findings).toEqual([hint('index.html', words.pageHandlersMoved(1, handlers?.path ?? ''))])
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
})
