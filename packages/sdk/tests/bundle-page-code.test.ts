// fitPage and an `on...=` attribute whose code is not code: a browser compiles each attribute apart, so one that does not parse fails alone, when its event comes, and
// every other handler of the page runs. The file `build` and `dev` write holds the code of every moved attribute in one script, so a value that does not parse as the
// body of a function would stop every handler of the page, and one written to close the function would run when the file loads. `takeHandlers` compiles each value as
// the body of the function a browser makes of it, which parses it and never runs it; a value that does not compile stays where it is written and is said.
import { Script } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { markerOf } from '../src/bundle/page-handlers.ts'
import { fitPage } from '../src/bundle/page.ts'
import type { FittedPage } from '../src/bundle/page.ts'
import { hint, warning } from '../src/findings.ts'
import * as words from '../src/words.ts'
import { StandPage } from './page-stand-page.ts'

/** `value` as the text of an attribute written in double quotes, as a hand-written page holds it. */
const attr = (value: string): string => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
/** A page whose second button holds `second`, on line 5; the first holds code that parses. */
const pageWith = (second: string): string => `<!doctype html>\n<html><head><title>t</title></head>\n<body>\n<button id="a" onclick="good()">a</button>\n<button id="b" onclick="${attr(second)}">b</button>\n</body></html>\n`
const early = (fitted: FittedPage): string => fitted.files.find((file) => file.path.includes('.early.'))?.text ?? ''
const rowsIn = (text: string): number => (text.match(/\n {4}\["[0-9a-f]{16}", "/g) ?? []).length
/** The marker an element gets that held this one row, and the row as the early file holds it. */
const markerFor = (event: string, code: string, window = false): string => markerOf([{ event, window, code }])
const rowLine = (event: string, code: string, window = false): string => `["${markerFor(event, code, window)}", "${event}", ${String(window)}, function (event) {\n${code}\n    }]`
const said = (line: number, element = 'button', attribute = 'onclick'): ReturnType<typeof warning> => warning('index.html', words.pageHandlerNotCode(line, element, attribute))

/** Values that made a syntax error in the early file, a file that calls at once, or a clean file. */
const REFUSED = ['}', "alert('unclosed", 'alert(', '${fn}', '<%= x %>', 'alert(1) /*', '}]];alert(1);[[function(){', '}, alert(2), function(){', 'a;}function x(){', '`unclosed', '})(); alert(3); (function(){']

describe('an on... attribute whose code does not compile', () => {
  it.each(REFUSED)('leaves the file the page loads a script that compiles, runs nothing when it loads, and has every other handler of the page working: %s', (value) => {
    const fitted = fitPage(pageWith(value), 'index.html')
    const file = early(fitted)
    expect(() => new Script(file)).not.toThrow()
    const page = new StandPage()
    const alerts: string[] = []
    let good = 0
    page.globals.alert = (shown: unknown) => { alerts.push(String(shown)) }
    page.globals.good = () => { good += 1 }
    const button = page.element(markerFor('click', 'good()'))
    page.runScript(file)
    page.readParsed()
    button.dispatch('click')
    expect(alerts).toEqual([])
    expect(good).toBe(1)
  })

  it.each(REFUSED)('stays where it is written, is said once at its line, and is in no file: %s', (value) => {
    const fitted = fitPage(pageWith(value), 'index.html')
    const file = early(fitted)
    expect(fitted.findings).toEqual([said(5), hint('index.html', words.pageEarlyMoved(1, fitted.files.find((one) => one.path.includes('.early.'))?.path ?? ''))])
    expect(fitted.text).toContain(`<button id="b" onclick="${attr(value)}">b</button>`)
    expect(fitted.text).toContain(`<button id="a" data-orivon-on="${markerFor('click', 'good()')}">a</button>`)
    expect(fitted.text.match(/data-orivon-on=/g)).toHaveLength(1)
    expect(file).toContain(rowLine('click', 'good()'))
    expect(rowsIn(file)).toBe(1)
  })

  it('is the mis-quoted attribute of a hand-written page too, which a parser cuts at the quote: onclick="alert("hi")" is the code `alert(` and an attribute of its own', () => {
    const fitted = fitPage('<!doctype html>\n<html><head></head>\n<body>\n<button onclick="good()">a</button>\n<button onclick="alert("hi")">b</button>\n</body></html>\n', 'index.html')
    expect(fitted.findings.filter((finding) => finding.level === 'warning')).toEqual([said(5)])
    expect(fitted.text).toContain('<button onclick="alert("hi")">b</button>')
    expect(early(fitted)).toContain('good()')
    expect(() => new Script(early(fitted))).not.toThrow()
  })

  it('says each such attribute once, in the order the page writes them, and moves the others', () => {
    const page = '<!doctype html>\n<html><head><title>t</title></head>\n<body>\n<a onclick="}">a</a>\n<b onmouseover="one()">b</b>\n<i\n  id="i"\n  onfocus="alert(">i</i>\n<u onclick="two()" onkeydown="}">u</u>\n</body></html>\n'
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings.filter((finding) => finding.level === 'warning')).toEqual([said(4, 'a'), said(8, 'i', 'onfocus'), said(9, 'u', 'onkeydown')])
    for (const kept of ['<a onclick="}">a</a>', 'onfocus="alert("', 'onkeydown="}"']) expect(fitted.text, kept).toContain(kept)
    expect(rowsIn(early(fitted))).toBe(2)
    expect(early(fitted)).toContain('one()')
    expect(early(fitted)).toContain('two()')
  })

  it('leaves a page whose every handler is such an attribute with no file but the link, and says each', () => {
    const page = '<!doctype html>\n<html><head><title>t</title></head>\n<body>\n<button onclick="}">a</button><button onfocus="alert(">b</button>\n</body></html>\n'
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files).toEqual([])
    expect(fitted.findings).toEqual([said(4), said(4, 'button', 'onfocus')])
    expect(fitted.text).not.toContain('data-orivon-on')
    expect(fitted.text).toContain('<button onclick="}">a</button><button onfocus="alert(">b</button>')
  })

  it('is said for the window\'s, <html>\'s and <head>\'s attributes too, and the other rows of the file are written', () => {
    const page = '<!doctype html>\n<html onclick="}" ondblclick="html()">\n<head onclick="alert("><title>t</title></head>\n<body onload="ready()" onresize="}"><p>x</p></body></html>\n'
    const fitted = fitPage(page, 'index.html')
    const handlers = early(fitted)
    expect(fitted.findings.filter((finding) => finding.level === 'warning')).toEqual([said(2, 'html'), said(3, 'head'), said(4, 'body', 'onresize')])
    expect(handlers).toContain(rowLine('dblclick', 'html()'))
    expect(handlers).toContain(rowLine('load', 'ready()', true))
    expect(rowsIn(handlers)).toBe(2)
    expect(() => new Script(handlers)).not.toThrow()
    expect(fitted.text).toContain(`<html onclick="}" data-orivon-on="${markerFor('dblclick', 'html()')}">`)
  })

  it('is compiled with the parameters its kind takes: the window\'s error handler has five, every other has the event', () => {
    const redeclared = (page: string): FittedPage => fitPage(page, 'index.html')
    expect(redeclared('<body onerror="let source = 1; return source"><p>x</p></body>').findings.filter((finding) => finding.level === 'warning')).toEqual([said(1, 'body', 'onerror')])
    expect(redeclared('<body onerror="return source + lineno"><p>x</p></body>').findings.filter((finding) => finding.level === 'warning')).toEqual([])
    expect(redeclared('<img onerror="let source = 1; return source">').findings.filter((finding) => finding.level === 'warning')).toEqual([])
    expect(redeclared('<body onload="let lineno = 1"><p>x</p></body>').findings.filter((finding) => finding.level === 'warning')).toEqual([])
    for (const page of ['<img onerror="let event = 1">', '<body onerror="let event = 1"><p>x</p></body>']) {
      expect(redeclared(page).findings.filter((finding) => finding.level === 'warning'), page).toEqual([said(1, page.slice(1, page.indexOf(' ')), 'onerror')])
    }
  })

  it('gives a second pass over its result the same bytes and the same warning, at the line of the text it is given: the link and the early file\'s tag a first pass wrote on lines of their own move it down two', () => {
    const page = '<!doctype html>\n<html>\n<head>\n<title>t</title>\n</head>\n<body>\n<button id="a" onclick="good()">a</button>\n<button id="b" onclick="}">b</button>\n</body></html>\n'
    const first = fitPage(page, 'index.html')
    const second = fitPage(first.text, 'index.html')
    expect(first.findings.filter((finding) => finding.level === 'warning')).toEqual([said(8)])
    expect(second.text).toBe(first.text)
    expect(second.findings).toEqual([said(10)])
  })

  it('does not say an attribute that holds nothing, which no browser runs either', () => {
    const fitted = fitPage('<button onclick=" " onfocus="">a</button>', 'index.html')
    expect(fitted.findings).toEqual([])
    expect(fitted.files).toEqual([])
  })
})

describe('the code of an attribute the check never runs', () => {
  it('is compiled and not run: no value of the page is called, a value that compiles with a side effect included', () => {
    const marker = 'S44_RAN'
    Reflect.deleteProperty(globalThis, marker)
    const fitted = fitPage(pageWith(`}, (globalThis.${marker} = 1), function(){`), 'index.html')
    expect(fitted.findings.filter((finding) => finding.level === 'warning')).toEqual([said(5)])
    for (const code of [`globalThis.${marker} = 2`, `(function () { globalThis.${marker} = 3 })()`, `throw new Error('${marker}')`, `for (;;) {}`]) {
      const ok = fitPage(`<button onclick="${attr(code)}">a</button>`, 'index.html')
      expect(ok.findings.filter((finding) => finding.level === 'warning'), code).toEqual([])
      expect(early(ok), code).toContain(code)
    }
    expect(Reflect.has(globalThis, marker)).toBe(false)
  })

  it.each([
    'return "</script><b>"',
    '"use strict"; return this',
    'return false',
    'return arguments.length',
    'var await = 1; return await',
    'outer: for (;;) { break outer } return 1',
    'return 7 // trailing comment',
    'return 8 <!-- html comment',
    '--> a close comment\nreturn 9',
    'with ({ a: 1 }) { a }',
    "import('./a.js')"
  ])('moves code a browser compiles, as it did: %s', (value) => {
    const fitted = fitPage(`<button onclick="${attr(value)}">a</button>`, 'index.html')
    expect(fitted.findings.filter((finding) => finding.level === 'warning')).toEqual([])
    expect(early(fitted)).toContain(rowLine('click', value))
    expect(fitted.text).toContain(`<button data-orivon-on="${markerFor('click', value)}">a</button>`)
  })
})

describe('an on... attribute whose code does not compile, inside a <template>', () => {
  it('stays where it is written and is said as any other is, and the handler beside it in the template is moved', () => {
    const fitted = fitPage('<!doctype html>\n<html><head><title>t</title></head>\n<body>\n<template id="row"><button id="a" onclick="go(">a</button><button id="b" onclick="good()">b</button></template>\n</body></html>\n', 'index.html')
    expect(fitted.text).toContain('<button id="a" onclick="go(">a</button>')
    expect(fitted.text).not.toContain('onclick="good()"')
    expect(early(fitted)).toContain('good()')
    expect(early(fitted)).not.toContain('go(\n')
    expect(fitted.findings.filter((finding) => finding.level === 'warning')).toEqual([said(4)])
  })
})
