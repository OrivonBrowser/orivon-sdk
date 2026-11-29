// The name of a page in the first line of the files `build` and `dev` write beside it. JavaScript ends a `//` comment at a line feed, a carriage return, U+2028 and
// U+2029, and a classic script reads `<!--` as the start of a comment to the end of the line, so a name that holds one of them followed by code would run that code
// in the page's own file. The name is written as `encodeURIComponent` writes it, which holds none of them, and each file compiles and does what it does under a plain name.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Script } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import type { FittedPage } from '../src/bundle/page.ts'
import { fitTree } from '../src/bundle/tree.ts'
import { temporary } from './bundle-support.ts'
import { StandPage } from './page-stand.ts'

/** A page with a handler of the window and one of an element: an early file and a handlers file that holds a row. */
const BOTH = '<!doctype html><html><head></head><body onload="go()"><button id="b" onclick="go(event)">x</button></body></html>'
/** A page with a handler of an element only: an early file, and the handlers file that tells it the body has been read. */
const ELEMENT = '<!doctype html><html><head></head><body><button id="b" onclick="go(event)">x</button></body></html>'
const LINE_END = /\r\n|[\n\r\u2028\u2029]/
const ENDS = { LF: '\n', CR: '\r', 'CR LF': '\r\n', 'U+2028': '\u2028', 'U+2029': '\u2029' }
/** A name that ends the comment, runs `alert(1)` and starts an HTML-like comment over the rest of the line. */
const crafted = (end: string): string => `a${end}alert(1);${end}<!--.html`

const fileOf = (fitted: FittedPage, kind: 'early' | 'handlers'): string => fitted.files.find((file) => file.path.includes(`.${kind}.`))?.text ?? ''

/** What a page does when both its files are run as script tags and then a click, a load of the window: the calls its own `go` got, and what `alert` was asked. */
function runPage (fitted: FittedPage, marker: number): { went: number, alerts: string[] } {
  const page = new StandPage()
  const alerts: string[] = []
  let went = 0
  page.globals.alert = (value: unknown) => { alerts.push(String(value)) }
  page.globals.go = () => { went += 1 }
  const button = page.element(marker)
  page.runScript(fileOf(fitted, 'early'))
  page.runScript(fileOf(fitted, 'handlers'))
  page.readParsed()
  button.dispatch('click')
  page.window.dispatch('load')
  return { went, alerts }
}

describe('a page whose name holds a line end', () => {
  it.each(Object.entries(ENDS))('has each file write the name as text in its first line, so that the line is the one comment, and the file compiles (%s)', (_label, end) => {
    const name = crafted(end)
    const fitted = fitPage(BOTH, name)
    expect(fitted.files.map((file) => file.path.split('.').at(-3)).sort()).toEqual(['early', 'handlers'])
    for (const kind of ['early', 'handlers'] as const) {
      const text = fileOf(fitted, kind)
      const first = text.slice(0, text.indexOf('\n'))
      expect(first, kind).toMatch(/^\/\/ /)
      expect(first, kind).toContain(encodeURIComponent(name))
      expect(text, `${kind} holds no line end but the line feeds it is written with`).not.toMatch(/[\r\u2028\u2029]/)
      expect(text.split(LINE_END)[0], kind).toBe(first)
      expect(() => new Script(text), kind).not.toThrow()
    }
  })

  it.each(Object.entries(ENDS))('runs the files as the same page runs under a plain name, and runs nothing the name says (%s)', (_label, end) => {
    const plain = runPage(fitPage(BOTH, 'index.html'), 2)
    expect(plain).toEqual({ went: 2, alerts: [] })
    expect(runPage(fitPage(BOTH, crafted(end)), 2)).toEqual(plain)
  })

  it.each(Object.entries(ENDS))('has the handlers file that only tells the early file the body has been read write the name the same way (%s)', (_label, end) => {
    const fitted = fitPage(ELEMENT, crafted(end))
    const tell = fileOf(fitted, 'handlers')
    expect(tell).toMatch(/^\/\/ The body of /)
    expect(tell.slice(0, tell.indexOf('\n'))).toContain(encodeURIComponent(crafted(end)))
    expect(tell).not.toMatch(/[\r\u2028\u2029]/)
    expect(() => new Script(tell)).not.toThrow()
    expect(runPage(fitted, 1)).toEqual({ went: 1, alerts: [] })
  })

  it.each([
    ['a U+2028 and nothing crafted, which ended the comment and left the file a syntax error', 'plain\u2028name.html'],
    ['a name of quotes and the marks of a template', 'quote"<%#?.html'],
    ['a name that closes a block comment', 'a*/alert(1)/*.html'],
    ['a name of control characters', 'a\u0000b\u007fc\u001f.html'],
    ['a name in a folder', 'folder/a\u2029alert(1);\u2029<!--.html']
  ])('has a file that compiles and calls nothing for %s', (_label, name) => {
    const fitted = fitPage(BOTH, name)
    for (const kind of ['early', 'handlers'] as const) expect(() => new Script(fileOf(fitted, kind)), kind).not.toThrow()
    expect(runPage(fitted, 2)).toEqual({ went: 2, alerts: [] })
  })

  it('keeps the name readable: a name of letters, digits and the marks encodeURIComponent leaves is written as it is', () => {
    expect(fileOf(fitPage(BOTH, 'docs/my-page_1.v2.html'), 'early').startsWith('// The on... attributes of my-page_1.v2.html, set on')).toBe(true)
    expect(fileOf(fitPage(BOTH, 'index.html'), 'handlers').startsWith('// The on... attributes of index.html, set on')).toBe(true)
  })

  it('is no different in a folder the build writes: a page named so that holds a U+2028 gets files that compile and call nothing', () => {
    const root = temporary()
    mkdirSync(root, { recursive: true })
    writeFileSync(join(root, 'index.html'), BOTH)
    writeFileSync(join(root, 'a\u2028alert(document.title);\u2028<!--.html'), BOTH)
    const fitted = fitTree(root)
    expect(fitted.findings.filter((finding) => finding.level === 'problem')).toEqual([])
    const written = readdirSync(root).filter((name) => /\.(?:early|handlers)\.[0-9a-f]{12}\.js$/.test(name))
    expect(written).toHaveLength(4)
    for (const name of written) {
      const text = readFileSync(join(root, name), 'utf8')
      expect(() => new Script(text), name).not.toThrow()
      expect(text.slice(0, text.indexOf('\n')), name).not.toMatch(/[\u2028\u2029]/)
      const page = new StandPage()
      const alerts: string[] = []
      page.globals.alert = (value: unknown) => { alerts.push(String(value)) }
      page.globals.go = () => undefined
      page.runScript(text)
      expect(alerts, name).toEqual([])
    }
  })
})
