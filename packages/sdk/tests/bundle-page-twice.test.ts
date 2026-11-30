// fitPage and an `on...=` attribute the page writes more than once for one element: on one tag (`<button onclick="A()" onclick="B()">`), or again on a later `<body>` or `<html>`
// tag, the only two elements a later tag gives attributes to. A browser keeps the first and drops the rest, so a build that moved the first and left the text of the next would
// make the built page read the next as the attribute. The first is left where it is written and said, the element's other attributes are moved as ever, and an element the
// parser makes again (`<b onclick>` inside a `<p>` that closes it) is the page's own, written once, so nothing is said of it.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { readPage } from '../src/bundle/page-read.ts'
import { hint, warning } from '../src/findings.ts'
import type { Finding } from '../src/findings.ts'
import * as words from '../src/words.ts'

const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
/** The head of a page that holds the link already, so that `fitPage` writes into it only what a moved attribute asks for: seven lines, so a tag after it is on line 8. */
const HEAD = `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>t</title>\n${LINK}\n</head>\n`
const BUTTON = '<button onclick="go()">go</button>'
/** The line `needle` starts on, from 1. */
const lineOf = (page: string, needle: string): number => page.slice(0, page.indexOf(needle)).split('\n').length
const repeated = (...items: [element: string, attribute: string, line: number][]): Finding =>
  warning('index.html', words.pageRepeatedHandlers(items.map(([element, attribute, line]) => ({ element, attribute, line }))))
const late = (...items: [element: string, attribute: string][]): Finding => warning('index.html', words.pageLateHandlers(items.map(([element, attribute]) => ({ element, attribute }))))
const moved = (count: number, path: string): Finding => hint('index.html', words.pageEarlyMoved(count, path))

describe('an on...= attribute of <body> or <html> written again on a later tag', () => {
  const SECOND = `${HEAD}<body onload="A()">\n<p>x</p>\n<body onload="B()">\n<p>y</p>\n</body>\n</html>\n`
  const SECOND_AFTER_SCRIPT = `${HEAD}<body onload="A()">\n<p>x</p>\n<script src="mid.js"></script>\n<body onload="B()">\n<p>y</p>\n</body>\n</html>\n`
  const HTML_TWICE = `${HEAD.replace('<html lang="en">', '<html lang="en" onclick="A()">')}<body>\n<p>x</p>\n<html onclick="B()">\n</body>\n</html>\n`

  it.each([
    ['a second <body> tag', SECOND, 'body', 'onload', '<body onload="A()">'],
    ['a second <body> tag behind a script', SECOND_AFTER_SCRIPT, 'body', 'onload', '<body onload="A()">'],
    ['a second <html> tag', HTML_TWICE, 'html', 'onclick', '<html lang="en" onclick="A()">']
  ])('is said once for %s, with the line of the first, never moved, and the page is left exactly as it was', (_name, page, element, attribute, first) => {
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual([repeated([element, attribute, lineOf(page, first)])])
    expect(fitted.files).toEqual([])
    expect(fitted.text).toBe(page)
    expect(fitted.text).not.toContain('onorivon')
    expect(fitted.text).toContain('A()')
    expect(fitted.text).toContain('B()')
    const again = fitPage(fitted.text, 'index.html')
    expect(again.text).toBe(fitted.text)
    expect(again.findings).toEqual(fitted.findings)
  })

  it.each([
    ['a second <body> tag', SECOND],
    ['a second <body> tag behind a script', SECOND_AFTER_SCRIPT]
  ])('moves the other handlers of the page as ever for %s, in the file the page would get without the repeated attribute', (_name, page) => {
    const withButton = page.replace('<p>y</p>', `<p>y</p>\n${BUTTON}`)
    const fitted = fitPage(withButton, 'index.html')
    expect(fitted.files).toHaveLength(1)
    expect(fitted.files[0]?.text).toContain('go()')
    expect(fitted.files[0]?.text).not.toContain('A()')
    expect(fitted.files[0]?.text).not.toContain('B()')
    expect(fitted.findings).toEqual([repeated(['body', 'onload', 8]), moved(1, fitted.files[0]?.path ?? '')])
    expect(fitted.text).toContain('<body onload="A()">')
    expect(fitted.text).toContain('<body onload="B()">')
    expect(fitted.text).toContain('<button onorivon="')
    const without = fitPage(withButton.replaceAll(/ onload="[AB]\(\)"/g, ''), 'index.html')
    expect(fitted.files).toEqual(without.files)
  })

  it('says an attribute of the first tag written again and one the later tag adds, each as what it is, in two warnings, and moves neither', () => {
    const page = `${HEAD}<body onload="A()">\n<p>x</p>\n<body onload="B()" onresize="C()">\n</body>\n</html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual([late(['body', 'onresize']), repeated(['body', 'onload', 8])])
    expect(fitted.files).toEqual([])
    expect(fitted.text).toBe(page)
  })

  it('says it once for the element however many later tags write it, and the element holds the first only', () => {
    const page = `${HEAD}<body onload="A()">\n<body onload="B()">\n<body onload="C()">\n</body>\n</html>\n`
    expect(fitPage(page, 'index.html').findings).toEqual([repeated(['body', 'onload', 8])])
  })

  it('leaves an attribute that a later tag gave a body that had none, and a later tag after it that writes it again, to the warning for a later tag alone', () => {
    const page = `${HEAD}<body>\n<p>x</p>\n<body onload="A()">\n<body onload="B()">\n</body>\n</html>\n`
    expect(fitPage(page, 'index.html').findings).toEqual([late(['body', 'onload'])])
  })
})

describe('an on...= attribute written twice on one tag', () => {
  const TWICE = `${HEAD}<body>\n<button onclick="A()" onclick="B()" onfocus="F()">x</button>\n</body>\n</html>\n`

  it('is said with its line, left where it is written, and the other attributes of the element are moved', () => {
    const fitted = fitPage(TWICE, 'index.html')
    expect(fitted.files).toHaveLength(1)
    const early = fitted.files[0]?.text ?? ''
    expect(early).toContain('F()')
    expect(early).not.toContain('A()')
    expect(early).not.toContain('B()')
    expect(fitted.findings).toEqual([repeated(['button', 'onclick', 9]), moved(1, fitted.files[0]?.path ?? '')])
    expect(fitted.text).toContain('onclick="A()"')
    expect(fitted.text).toContain('onclick="B()"')
    expect(fitted.text).toMatch(/<button onclick="A\(\)" onorivon="[0-9a-f]{16}" onclick="B\(\)">x<\/button>/)
    expect(fitted.text).not.toContain('onfocus')
  })

  it('reads as the page as written does: the first stays where a browser keeps it, in the page a second pass leaves alone', () => {
    const fitted = fitPage(TWICE, 'index.html')
    const again = fitPage(fitted.text, 'index.html')
    expect(again.text).toBe(fitted.text)
    expect(again.files).toEqual([])
    expect(again.findings).toEqual([repeated(['button', 'onclick', lineOf(fitted.text, '<button')])])
  })

  it('is said as one warning for the page, in the order the page writes the first of each', () => {
    const page = `${HEAD}<body onclick="X()" onclick="Y()">\n<input onchange="A()" onchange="B()" onblur="C()" onblur="D()">\n</body>\n</html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files).toEqual([])
    expect(fitted.text).toBe(page)
    expect(fitted.findings).toEqual([repeated(['body', 'onclick', 8], ['input', 'onchange', 9], ['input', 'onblur', 9])])
  })

  it('takes the name in any case, a copy with no blank before it, and a name written three times once', () => {
    const upper = fitPage(`${HEAD}<body>\n<button ONCLICK="A()" onclick="B()" onclick="C()">x</button>\n</body>\n</html>\n`, 'index.html')
    expect(upper.findings).toEqual([repeated(['button', 'onclick', 9])])
    expect(upper.files).toEqual([])
    const tight = fitPage(`${HEAD}<body>\n<button onclick="A()"onclick="B()">x</button>\n</body>\n</html>\n`, 'index.html')
    expect(tight.findings).toEqual([repeated(['button', 'onclick', 9])])
    expect(tight.files).toEqual([])
  })

  it('does not take a name that only ends like an event for the event, nor an event that another event ends', () => {
    const page = `${HEAD}<body>\n<input onchange="A()" xonchange="1" xonchange="2" onselectionchange="S()" onselectionchange="T()">\n</body>\n</html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual([repeated(['input', 'onselectionchange', 9]), moved(1, fitted.files[0]?.path ?? '')])
    expect(fitted.files[0]?.text).toContain('A()')
    expect(fitted.files[0]?.text).not.toContain('S()')
  })

  it('says one inside a <template> that a script copies, as it says any, and leaves it', () => {
    const page = `${HEAD}<body>\n<template><button onclick="A()" onclick="B()">t</button></template>\n</body>\n</html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual([repeated(['button', 'onclick', 9])])
    expect(fitted.files).toEqual([])
    expect(fitted.text).toBe(page)
  })
})

describe('an attribute written more than once that changes nothing', () => {
  const PLAIN = `${HEAD}<body>\n<button class="a" onclick="go()">x</button>\n</body>\n</html>\n`

  it.each([
    ['an attribute that is no event', '<button class="a" class="b" onclick="go()">x</button>'],
    ['an on... name that is no event', '<button class="a" onfoo="1" onfoo="2" onclick="go()">x</button>'],
    ['an event written with no code twice', '<button class="a" onblur="" onblur="" onclick="go()">x</button>'],
    ['an event written with no code and then with code', '<button class="a" onblur="" onblur="late()" onclick="go()">x</button>']
  ])('is nothing for %s: the page is fitted as it is with the attribute written once, and nothing is said of it', (_name, button) => {
    const page = PLAIN.replace('<button class="a" onclick="go()">x</button>', button)
    const fitted = fitPage(page, 'index.html')
    const once = fitPage(PLAIN, 'index.html')
    expect(fitted.findings.filter((finding) => finding.level === 'warning')).toEqual([])
    expect(fitted.findings).toEqual(once.findings)
    expect(fitted.files).toEqual(once.files)
    expect(fitted.files[0]?.text).not.toContain('late()')
  })
})

describe('an element the parser makes again', () => {
  const MISNEST = `${HEAD}<body>\n<b onclick="A()">1<p id="p">2</b>3</p>\n</body>\n</html>\n`

  it('is the page\'s own element written once: no warning, one row, the marker written once', () => {
    const fitted = fitPage(MISNEST, 'index.html')
    expect(fitted.findings).toEqual([moved(1, fitted.files[0]?.path ?? '')])
    expect(fitted.files).toHaveLength(1)
    expect(fitted.files[0]?.text.match(/A\(\)/g)).toHaveLength(1)
    expect(fitted.text.match(/onorivon/g)).toHaveLength(1)
    expect(fitted.text).not.toContain('onclick')
  })
})

describe('readPage and the attributes written again', () => {
  const again = (text: string, name: string): string[] => readPage(text).elements.find((element) => element.name === name)?.again ?? ['(no such element)']

  it('names each event once for the element whose tag writes it again, and no element made again', () => {
    expect(again('<button onclick="A()" onclick="B()" onclick="C()" onfocus="F()">', 'button')).toEqual(['onclick'])
    expect(again('<button onclick="A()" onfocus="F()" onfocus="G()" onclick="B()">', 'button')).toEqual(['onfocus', 'onclick'])
    expect(again('<button onclick="A()">', 'button')).toEqual([])
    expect(readPage('<b onclick="A()">1<p>2</b>3</p>').elements.flatMap((element) => element.again)).toEqual([])
  })

  it('names it for the <body> and the <html> a later tag repeats it for, and for an element in a template', () => {
    expect(again('<html onclick="A()"><body onload="A()"><p>x<body onload="B()" onresize="R()"><html onclick="B()">', 'body')).toEqual(['onload'])
    expect(again('<html onclick="A()"><body onload="A()"><p>x<body onload="B()" onresize="R()"><html onclick="B()">', 'html')).toEqual(['onclick'])
    expect(readPage('<template><i onclick="A()" onclick="B()">t</i></template>').templated.map((element) => element.again)).toEqual([['onclick']])
  })
})
