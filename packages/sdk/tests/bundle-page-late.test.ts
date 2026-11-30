// fitPage and an `on...=` attribute the HTML parser gave `<body>` or `<html>` from a later tag: a second `<body>` or `<html>` tag, or a `<body>` tag written behind content that
// had opened the body. The parser reports such an attribute with a value and no place in the text, so it is never moved (no row, no marker, the early file as it would be
// without it), the page says it once in one warning, and the other attributes of the same element, which have a place, are moved as ever.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { hint, warning } from '../src/findings.ts'
import type { Finding } from '../src/findings.ts'
import * as words from '../src/words.ts'

const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
/** The head of a page that holds the link already, so that `fitPage` writes into it only what a moved attribute asks for. */
const HEAD = `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>t</title>\n${LINK}\n</head>\n`
const BUTTON = '<button onclick="go()">go</button>\n'
const said = (...late: [element: string, attribute: string][]): Finding => warning('index.html', words.pageLateHandlers(late.map(([element, attribute]) => ({ element, attribute }))))
const moved = (count: number, path: string): Finding => hint('index.html', words.pageEarlyMoved(count, path))
/** The page the review of the early file wrote for each shape: the body's own tag, then a later one; a script between the two; content ahead of the only `<body>` tag. */
const SECOND = `${HEAD}<body>\n<p>x</p>\n<body onload="siteMark('B')">\n<p>y</p>\n</body>\n</html>\n`
const SECOND_AFTER_SCRIPT = `${HEAD}<body>\n<p>x</p>\n<script src="mid.js"></script>\n<body onload="siteMark('B')">\n<p>y</p>\n</body>\n</html>\n`
const IMPLIED = `${HEAD}<p>x</p>\n<body onload="siteMark('B')">\n<p>y</p>\n</body>\n</html>\n`

describe('an on...= attribute of <body> from a later tag', () => {
  it.each([
    ['a second <body> tag', SECOND],
    ['a second <body> tag behind a script', SECOND_AFTER_SCRIPT],
    ['a <body> tag behind content, the page having no <body> tag before it', IMPLIED]
  ])('is said once for %s, never moved, and the page is left exactly as it was', (_name, page) => {
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual([said(['body', 'onload'])])
    expect(fitted.files).toEqual([])
    expect(fitted.text).toBe(page)
    expect(fitted.text).toContain(`onload="siteMark('B')"`)
    expect(fitted.text).not.toContain('onorivon')
    const again = fitPage(fitted.text, 'index.html')
    expect(again.text).toBe(fitted.text)
    expect(again.findings).toEqual(fitted.findings)
  })

  it.each([
    ['a second <body> tag', SECOND],
    ['a second <body> tag behind a script', SECOND_AFTER_SCRIPT],
    ['a <body> tag behind content', IMPLIED]
  ])('leaves the other handlers of the page moved as ever for %s, and the early file holds no row of it', (_name, page) => {
    const withButton = page.replace('<p>y</p>', `<p>y</p>\n${BUTTON.trim()}`)
    const fitted = fitPage(withButton, 'index.html')
    expect(fitted.files).toHaveLength(1)
    const early = fitted.files[0]?.text ?? ''
    expect(early).toContain('go()')
    expect(early).not.toContain('siteMark')
    expect(fitted.findings).toEqual([said(['body', 'onload']), moved(1, fitted.files[0]?.path ?? '')])
    expect(fitted.text).toContain(`onload="siteMark('B')"`)
    expect(fitted.text).toContain('<button onorivon="')
    expect(fitted.text).not.toContain('<body onorivon')
    expect(fitted.text).not.toContain('onclick')
    // The file is the one the page would get with the later attribute taken out of it, byte for byte.
    const without = fitPage(withButton.replace(` onload="siteMark('B')"`, ''), 'index.html')
    expect(fitted.files).toEqual(without.files)
  })

  it('moves the attributes of the first <body> tag and says those of a later one', () => {
    const page = `${HEAD}<body onload="a()">\n<p>x</p>\n<body onresize="b()">\n</body>\n</html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files).toHaveLength(1)
    const early = fitted.files[0]?.text ?? ''
    expect(early).toContain('a()')
    expect(early).not.toContain('b()')
    expect(fitted.text).toContain('<body onorivon="')
    expect(fitted.text).not.toContain('onload')
    expect(fitted.text).toContain('<body onresize="b()">')
    expect(fitted.findings).toEqual([said(['body', 'onresize']), moved(1, fitted.files[0]?.path ?? '')])
  })

  it('says each late attribute of the element in one warning, in the order the parser holds them', () => {
    const fitted = fitPage(`${HEAD}<body>\n<body onresize="b()" onload="a()" onclick="c()">\n</body>\n</html>\n`, 'index.html')
    expect(fitted.files).toEqual([])
    expect(fitted.findings).toEqual([said(['body', 'onresize'], ['body', 'onload'], ['body', 'onclick'])])
  })

  it('says one that is not code as late and never as code that does not compile, since nothing would move it', () => {
    const fitted = fitPage(`${HEAD}<body>\n<body onload="go(">\n</body>\n</html>\n`, 'index.html')
    expect(fitted.findings).toEqual([said(['body', 'onload'])])
    expect(fitted.files).toEqual([])
  })

  it.each([
    ['an empty on...= attribute', '<body onload="">'],
    ['an attribute that is no event', '<body class="late" data-x="1">'],
    ['the marker of a moved handler, which is no event', '<body onorivon="0123456789abcdef">'],
    ['an attribute the first tag holds already, which the parser keeps and the later one loses', '<body onload="siteMark(\'B\')">']
  ])('says nothing of %s on a later <body> tag', (_name, later) => {
    const first = later.includes('siteMark') ? '<body onload="siteMark(\'B\')">' : '<body>'
    const page = `${HEAD}${first}\n<p>x</p>\n${later}\n</body>\n</html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings.filter((finding) => finding.level === 'warning')).toEqual([])
  })
})

describe('an on...= attribute of <html> from a later tag', () => {
  it('is said once for a second <html> tag, never moved, and the page is left exactly as it was', () => {
    const page = `${HEAD}<body>\n<p>x</p>\n<html onclick="a()">\n</body>\n</html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual([said(['html', 'onclick'])])
    expect(fitted.files).toEqual([])
    expect(fitted.text).toBe(page)
  })

  it('is said when the page has no <html> tag before the one that holds it', () => {
    const page = `<!doctype html>\n<title>t</title>\n${LINK}\n<html onclick="a()">\n<body>\n<p>x</p>\n</body>\n</html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual([said(['html', 'onclick'])])
    expect(fitted.files).toEqual([])
    expect(fitted.text).toBe(page)
  })

  it('moves the attributes of the first <html> tag and says those of a later one', () => {
    const page = `<!doctype html>\n<html onclick="a()">\n<head>\n<title>t</title>\n${LINK}\n</head>\n<body>\n<p>x</p>\n<html onkeydown="b()">\n</body>\n</html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files).toHaveLength(1)
    const early = fitted.files[0]?.text ?? ''
    expect(early).toContain('a()')
    expect(early).not.toContain('b()')
    expect(fitted.text).toContain('<html onorivon="')
    expect(fitted.text).toContain('<html onkeydown="b()">')
    expect(fitted.findings).toEqual([said(['html', 'onkeydown']), moved(1, fitted.files[0]?.path ?? '')])
  })

  it('is said with one of <body> in one warning, the <html> first, as the page holds them', () => {
    const page = `${HEAD}<body>\n<p>x</p>\n<body onload="a()">\n<html onclick="b()">\n</body>\n</html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual([said(['html', 'onclick'], ['body', 'onload'])])
    expect(fitted.files).toEqual([])
    expect(fitted.text).toBe(page)
  })
})

describe('a page whose attributes all have a place', () => {
  /** The page as `fitPage` writes it, byte for byte: a page whose attributes all have a place is fitted as any page, and the early file's name follows the file's text. */
  const PAGE = `${HEAD}<body onload="init()">\n${BUTTON}</body>\n</html>\n`
  const WRITTEN = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>t</title>\n<link rel="orivon-manifest" href=".well-known/orivon.json">\n<script src="./index.early.82eb5287c30a.js"></script>\n</head>\n<body onorivon="ea6206b4f8248a81">\n<button onorivon="0a682ddc8960b3e9">go</button>\n</body>\n</html>\n'

  it('is fitted as any page, byte for byte: one <body onload> with nothing ahead of it is moved, and nothing is said but the hint of the move', () => {
    const fitted = fitPage(PAGE, 'index.html')
    expect(fitted.text).toBe(WRITTEN)
    expect(fitted.files.map((file) => file.path)).toEqual(['index.early.82eb5287c30a.js'])
    expect(fitted.findings).toEqual([moved(2, 'index.early.82eb5287c30a.js')])
  })

  it('is no different when a second <body> tag holds nothing that is an event', () => {
    const fitted = fitPage(PAGE.replace('<button', '<body class="x">\n<button'), 'index.html')
    expect(fitted.findings).toEqual([moved(2, 'index.early.82eb5287c30a.js')])
  })
})
