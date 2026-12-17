// fitPage, for the scripts of a page that run one after another: those that only run expressions and have nothing but whitespace, comments or a script that sets no order
// between them go into one file, each in a block of its own, and the file is named by its text, so that a page with the same scripts as another has the same file.
import { createHash } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { hint } from '../src/findings.ts'
import * as words from '../src/words.ts'

const digest = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 12)
/** The name a script file gets: `inline` and twelve hex digits of the file's text, whatever page holds it. */
const named = (text: string): string => `inline.${digest(text)}.js`
const part = (body: string): string => `try {\n${body}\n} catch (error) {\n  reportError(error)\n}`
/** The text of the one file that holds `bodies`, each in a block of its own. */
const merged = (...bodies: string[]): string => bodies.map(part).join('\n')
const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
const tag = (text: string): string => `<script src="./${named(text)}"></script>`
const texts = (page: string): string[] => fitPage(page, 'index.html').files.map((file) => file.text)

describe('scripts that run one after another', () => {
  it('go into one file at the place of the first, each in a block of its own, and the tags of the others are gone', () => {
    const page = '<html><head></head><body><p>a</p><script>one(1)</script>\n<script>two(2)</script></body></html>'
    const fitted = fitPage(page, 'index.html')
    const text = merged('one(1)', 'two(2)')
    expect(fitted.files).toEqual([{ path: named(text), text }])
    expect(fitted.text).toBe(`<html><head>${LINK}</head><body><p>a</p>${tag(text)}\n</body></html>`)
    expect(fitted.findings).toEqual([])
  })

  it('are all of a run, with whitespace and comments left where they stand, and the first tag keeps its other attributes', () => {
    const page = '<body><script id="first">one()</script>\n  <!-- two -->\n<script>two()</script><script>three()</script></body>'
    const text = merged('one()', 'two()', 'three()')
    expect(fitPage(page, 'index.html').text).toBe(`${LINK}<body><script id="first" src="./${named(text)}"></script>\n  <!-- two -->\n</body>`)
  })

  it('are named by the text of the file, so a page that holds them as another does names the same file, in its own folder', () => {
    const page = '<body><script>one()</script><script>two()</script></body>'
    const text = merged('one()', 'two()')
    expect(fitPage(page, 'index.html').files.map((file) => file.path)).toEqual([named(text)])
    expect(fitPage(page, 'about.html').files.map((file) => file.path)).toEqual([named(text)])
    expect(fitPage(page, 'docs/guide/index.html').files.map((file) => file.path)).toEqual([`docs/guide/${named(text)}`])
    expect(fitPage('<body><script>one()</script></body>', 'index.html').files).toEqual([{ path: named('one()'), text: 'one()' }])
  })

  it('run in the order of the page, in the one global scope, and one that throws does not stop the next', () => {
    const fitted = fitPage('<body><script>log.push(1); this.first = 1</script>\n<script>missing()</script><script>log.push(3); this.third = 3</script></body>', 'index.html')
    const [file] = fitted.files
    expect(fitted.files).toHaveLength(1)
    const log: number[] = []
    const reported: unknown[] = []
    const scope: Record<string, unknown> = { log, reportError: (error: unknown) => reported.push(error) }
    runInNewContext(file?.text ?? '', scope)
    expect(log).toEqual([1, 3])
    expect([scope['first'], scope['third']]).toEqual([1, 3])
    expect(reported).toHaveLength(1)
    expect(String(reported[0])).toContain('missing')
  })

  it('are the same on a second pass, which has none to move', () => {
    const once = fitPage('<body><script>one()</script><script>two()</script></body>', 'index.html')
    expect(fitPage(once.text, 'index.html')).toEqual({ text: once.text, files: [], findings: [] })
  })
})

describe('a script that is a run of its own', () => {
  it.each([
    ['a function declaration', 'function two () {}'],
    ['a let declaration', 'let two = 2'],
    ['a var declaration', 'var two = 2'],
    ['a class declaration', 'class Two {}'],
    ['a directive', '"use strict"; two()'],
    ['a statement that is no expression', 'if (two) { two() }'],
    ['a read of its own element', 'document.currentScript.remove()'],
    ['a write into the page', 'document.write("<i></i>")'],
    ['a list of the page\'s scripts', 'document.scripts.length'],
    ['a search for the scripts by tag', 'document.getElementsByTagName("script")'],
    ['a search for a script by selector', 'document.querySelector("script[data-x]")'],
    ['text that does not parse', 'two('],
    ['text that parses alone and not in a block', '#!two\ntwo()']
  ])('is left alone, with the one before it and the one after it, for %s', (_name, body) => {
    expect(texts(`<body><script>one(1)</script><script>${body}</script><script>three(3)</script></body>`)).toEqual(['one(1)', body, 'three(3)'])
  })

  it('is only the first of a run when its tag has an attribute a page can look for', () => {
    expect(texts('<body><script>one()</script><script id="two">two()</script><script>three()</script></body>')).toEqual(['one()', merged('two()', 'three()')])
    expect(texts('<body><script type="text/javascript" async defer nonce="n">one()</script><script type="text/javascript" nonce="n">two()</script></body>')).toEqual([merged('one()', 'two()')])
  })

  it('is read as far as the parser can, and a script nested deeper than that is a file of its own, not an error', () => {
    const deep = `x(${'['.repeat(2000)}${']'.repeat(2000)})`
    const fitted = fitPage(`<body><script>one()</script><script>${deep}</script></body>`, 'index.html')
    expect(fitted.findings).toEqual([])
    expect(fitted.files.map((file) => file.text).join('\n')).toContain(deep)
  })

  it('is no mention of its place when the word is only in a string, as the payload of a page is', () => {
    const body = 'self.__next_f.push([1,"document.write document.currentScript script"])'
    expect(texts(`<body><script>one()</script><script>${body}</script></body>`)).toEqual([merged('one()', body)])
  })

  it('is a module, which is never merged', () => {
    expect(texts('<body><script type="module">import("./a.js")</script><script type="module">import("./b.js")</script></body>')).toEqual(['import("./a.js")', 'import("./b.js")'])
    expect(texts('<body><script>one()</script><script type="module">import("./a.js")</script><script>three()</script></body>')).toEqual([merged('one()', 'three()'), 'import("./a.js")'])
  })
})

describe('what may stand between two scripts that run in order', () => {
  it.each([
    ['an async script', '<script src="a.js" async></script>'],
    ['a deferred script', '<script src="a.js" defer></script>'],
    ['a module script', '<script type="module" src="a.js"></script>'],
    ['an async script and a comment', '<script src="a.js" async></script><!-- x --><script src="b.js" defer></script>']
  ])('is %s, whose own place sets no order: the file stands before it, and the tag of the second is gone', (_name, between) => {
    const text = merged('one(1)', 'two(2)')
    expect(fitPage(`<body><script>one(1)</script>${between}<script>two(2)</script></body>`, 'index.html').text).toBe(`${LINK}<body>${tag(text)}${between}</body>`)
  })

  it('is an inline module script, which has a file of its own and lets the others pass', () => {
    const fitted = fitPage('<body><script>one(1)</script><script type="module">go()</script><script>two(2)</script></body>', 'index.html')
    const text = merged('one(1)', 'two(2)')
    expect(fitted.text).toBe(`${LINK}<body>${tag(text)}<script type="module" src="./${named('go()')}"></script></body>`)
    expect(fitted.files.map((file) => file.text).sort()).toEqual([text, 'go()'].sort())
  })

  it.each([
    ['a script that loads before the next', '<script src="a.js"></script>'],
    ['a script that is skipped where modules run', '<script src="a.js" nomodule></script>'],
    ['an element', '<div></div>'],
    ['a style sheet', '<link rel="stylesheet" href="a.css">'],
    ['text', 'hello'],
    ['a block of data', '<script type="application/json">{}</script>'],
    ['an import map', '<script type="importmap">{}</script>']
  ])('is not %s: the two stay two files', (_name, between) => {
    expect(texts(`<body><script>one(1)</script>${between}<script>two(2)</script></body>`)).toEqual(['one(1)', 'two(2)'])
  })

  it('is not a script that moves to a file and runs where it stands', () => {
    expect(texts('<body><script>one(1)</script><script>function between () {}</script><script>two(2)</script></body>')).toEqual(['one(1)', 'function between () {}', 'two(2)'])
  })

  it('is not the end of the head, where the body begins', () => {
    expect(texts('<html><head><script>one(1)</script></head><body><script>two(2)</script></body></html>')).toEqual(['one(1)', 'two(2)'])
  })
})

describe('a page as a Next.js export writes it', () => {
  const rowsOf = (...bodies: string[]): string => bodies.map((body) => `<script>${body}</script>`).join('')
  const queue = '(globalThis["QUEUE"] || (globalThis["QUEUE"] = [])).push({"chunks":["static/chunks/a.js"]});'
  const start = '(self.__next_f=self.__next_f||[]).push([0])'
  const first = 'self.__next_f.push([1,"0:{\\"a\\":1}\\n"])'
  const last = 'self.__next_f.push([1,"b:null\\n"])'
  const page = `<!DOCTYPE html><html lang="en"><head><meta charSet="utf-8"/><script src="/_next/static/chunks/runtime.js" async=""></script></head><body><div hidden=""><!--$--><!--/$--></div><p>Hello</p><!--$--><!--/$--><script id="_R_">${queue}</script><script src="/_next/static/chunks/a.js" async=""></script>${rowsOf(start, first, last)}</body></html>`

  it('has the queue push, the payload pushes and the chunk between them in one file, and the chunk where it stands', () => {
    const fitted = fitPage(page, 'index.html')
    const text = merged(queue, start, first, last)
    expect(fitted.files).toEqual([{ path: named(text), text }])
    expect(fitted.text).toBe(page.replace('</head>', '<link rel="orivon-manifest" href="/.well-known/orivon.json"></head>')
      .replace(`<script id="_R_">${queue}</script>`, `<script id="_R_" src="/${named(text)}"></script>`)
      .replace(rowsOf(start, first, last), ''))
    expect(fitted.findings).toEqual([])
  })

  it('still hints at a script that reads its own element, which is a file of its own', () => {
    const reads = 'document.currentScript.src'
    const fitted = fitPage(`<body><script>one()</script><script>${reads}</script></body>`, 'index.html')
    expect(fitted.findings).toEqual([hint('index.html', words.pageCurrentScript(1))])
    expect(fitted.files.map((file) => file.text)).toEqual(['one()', reads])
  })
})
