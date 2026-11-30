// fitPage and an attribute that moving an inline script takes off its tag (`async`, `defer` off a classic script only, `integrity` and `nonce` off either) written more than once on
// that tag. A browser keeps the first copy and drops the rest, so a move that took the first off and left the next would make the built tag read the next one: a `defer` that
// delays the script, or an `integrity` hash that never matches. Such a script is left in its tag as written and said, and a script the move would not reach is as ever.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { repeatedHandlers } from '../src/bundle/page-handlers.ts'
import { readPage } from '../src/bundle/page-read.ts'
import type { PageElement } from '../src/bundle/page-read.ts'
import { hint, warning } from '../src/findings.ts'
import type { Finding } from '../src/findings.ts'
import * as words from '../src/words.ts'

const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
/** The head of a page that holds the link already, so that `fitPage` writes into it only what a moved attribute asks for: seven lines, so a tag after it is on line 8. */
const HEAD = `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>t</title>\n${LINK}\n</head>\n`
const pageOf = (tag: string): string => `${HEAD}<body>\n${tag}\n</body>\n</html>\n`
/** The tag's line in `pageOf`: the first line of the body. */
const LINE = 9
const said = (line: number, ...attributes: string[]): Finding => warning('index.html', words.pageRepeatedScriptAttributes(line, attributes))
const scripts = (text: string): PageElement[] => readPage(text).elements.filter((element) => element.name === 'script')
const only = (text: string): PageElement => {
  const [found] = scripts(text)
  if (found === undefined) throw new Error('the page holds no script')
  return found
}

describe('an attribute a move takes off a script, written more than once on its tag', () => {
  it.each([
    ['defer twice', '<script defer defer>go()</script>', ['defer']],
    ['async twice', '<script async async>go()</script>', ['async']],
    ['defer in two cases', '<script DEFER defer>go()</script>', ['defer']],
    ['defer written three times', '<script defer defer defer>go()</script>', ['defer']],
    ['integrity twice, the hash of the code and another', '<script integrity="sha256-x" integrity="sha256-y">go()</script>', ['integrity']],
    ['integrity twice on a module script', '<script type="module" integrity="sha256-x" integrity="sha256-y">go()</script>', ['integrity']],
    ['nonce twice', '<script nonce="a" nonce="b">go()</script>', ['nonce']],
    ['nonce twice on a module script', '<script type="module" nonce="a" nonce="b">go()</script>', ['nonce']],
    ['two of them', '<script async async defer defer>go()</script>', ['async', 'defer']],
    ['one of them beside one written once', '<script async defer defer id="s" nonce="n">go()</script>', ['defer']],
    ['one with no value, and one with', '<script defer integrity="a" defer integrity="b">go()</script>', ['defer', 'integrity']]
  ])('is left in its tag as written, with no file and no hint, and said once with its line: %s', (_name, tag, attributes) => {
    const page = pageOf(tag)
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual([said(LINE, ...attributes)])
    expect(fitted.files).toEqual([])
    expect(fitted.text).toBe(page)
  })

  it('is said at the line of its own tag, beside the scripts that are moved as ever', () => {
    const page = pageOf('<script>one()</script>\n<script defer defer>two()</script>\n<script nonce="n">three()</script>')
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files.map((file) => file.text)).toEqual(['one()', 'three()'])
    expect(fitted.findings).toEqual([said(LINE + 1, 'defer')])
    expect(fitted.text).toContain('<script defer defer>two()</script>')
    expect(fitted.text).not.toContain('one()')
    expect(fitted.text).not.toContain('three()')
  })

  it('is left the same on a second pass: the same text, and the same warning', () => {
    const page = pageOf('<script>one()</script>\n<script defer defer>two()</script>')
    const fitted = fitPage(page, 'index.html')
    const again = fitPage(fitted.text, 'index.html')
    expect(again.text).toBe(fitted.text)
    expect(again.files).toEqual([])
    expect(again.findings).toEqual(fitted.findings)
  })

  it('is read as the page as written does: the first copy a browser keeps stands where it is written', () => {
    const fitted = fitPage(pageOf('<script integrity="sha256-x" integrity="sha256-y">go()</script>'), 'index.html')
    expect(scripts(fitted.text)[0]?.attrs.get('integrity')).toBe('sha256-x')
    expect(scripts(fitted.text)[0]?.attrs.has('src')).toBe(false)
  })
})

describe('a script whose repeated attribute no move takes off, or that no move reaches', () => {
  it.each([
    ['async twice on a module script', '<script type="module" async async>go()</script>', /^<script type="module" async src="\.\/index\.inline\.[0-9a-f]{12}\.js" async><\/script>$/],
    ['defer twice on a module script', '<script type="module" defer defer>go()</script>', /^<script type="module" defer src="\.\/index\.inline\.[0-9a-f]{12}\.js" defer><\/script>$/]
  ])('is moved as ever, and nothing is said: %s', (_name, tag, moved) => {
    const fitted = fitPage(pageOf(tag), 'index.html')
    expect(fitted.findings).toEqual([])
    expect(fitted.files.map((file) => file.text)).toEqual(['go()'])
    expect(fitted.text.split('\n')[8]).toMatch(moved)
  })

  it.each([
    ['defer', '<script defer>go()</script>', /^<script src="\.\/index\.inline\.[0-9a-f]{12}\.js"><\/script>$/],
    ['async', '<script async>go()</script>', /^<script src="\.\/index\.inline\.[0-9a-f]{12}\.js"><\/script>$/],
    ['integrity', '<script integrity="sha256-x">go()</script>', /^<script src="\.\/index\.inline\.[0-9a-f]{12}\.js"><\/script>$/],
    ['nonce', '<script nonce="n">go()</script>', /^<script src="\.\/index\.inline\.[0-9a-f]{12}\.js"><\/script>$/],
    ['integrity on a module script', '<script type="module" integrity="sha256-x">go()</script>', /^<script type="module" src="\.\/index\.inline\.[0-9a-f]{12}\.js"><\/script>$/]
  ])('is moved as ever, the attribute off its tag and nothing said, when %s is written once', (_name, tag, moved) => {
    const fitted = fitPage(pageOf(tag), 'index.html')
    expect(fitted.findings).toEqual([])
    expect(fitted.files.map((file) => file.text)).toEqual(['go()'])
    expect(fitted.text.split('\n')[8]).toMatch(moved)
  })

  it.each([
    ['a script with a src', '<script src="a.js" defer defer></script>'],
    ['a script with a src and a text a browser ignores', '<script src="a.js" defer defer>go()</script>'],
    ['a script with no code', '<script defer defer></script>'],
    ['a script with only blanks', '<script defer defer>  \n </script>'],
    ['a block of data', '<script type="application/json" defer defer>{"a":1}</script>'],
    ['an import map', '<script type="importmap" nonce="a" nonce="b">{}</script>']
  ])('is left as written, with the warnings it has ever had alone: %s', (_name, tag) => {
    const page = pageOf(tag)
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files).toEqual([])
    expect(fitted.text).toBe(page)
    expect(fitted.findings.filter((finding) => finding.what.includes('written more than once'))).toEqual([])
    expect(fitted.findings.filter((finding) => finding.level === 'warning').map((finding) => finding.what)).toEqual(tag.includes('importmap') ? [words.pageImportMap(LINE)] : [])
  })

  it('is said as never closed alone when its tag is never closed', () => {
    const page = pageOf('<script defer defer>go()')
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual([warning('index.html', words.pageUnclosedScript(LINE))])
    expect(fitted.files).toEqual([])
  })

  it('is left with the rest of its page, said as the page is, when the page\'s <base> points outside the site', () => {
    const page = `${HEAD.replace('</head>', '<base href="https://cdn.example.com/app/">\n</head>')}<body>\n<script defer defer>go()</script>\n</body>\n</html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings).toEqual([warning('index.html', words.pageBaseOutside(7, 'https://cdn.example.com/app/'))])
    expect(fitted.files).toEqual([])
    expect(fitted.text).toBe(page)
  })

  it('is left as written inside an <svg>, a script of foreign content that no move reaches', () => {
    const page = pageOf('<svg><script defer defer>go()</script></svg>')
    const fitted = fitPage(page, 'index.html')
    expect(fitted.findings.map((finding) => finding.what)).toEqual([words.pageSvgScript(LINE)])
    expect(fitted.text).toBe(page)
  })
})

describe('a handler on a page that holds a script with a repeated attribute', () => {
  it('is moved as ever, and the script is said beside the early file\'s hint', () => {
    const page = pageOf('<script defer defer>go()</script>\n<button onclick="A()">x</button>')
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files).toHaveLength(1)
    expect(fitted.files[0]?.text).toContain('A()')
    expect(fitted.findings).toEqual([said(LINE, 'defer'), hint('index.html', words.pageEarlyMoved(1, fitted.files[0]?.path ?? ''))])
    expect(fitted.text).toContain('<script defer defer>go()</script>')
  })
})

describe('readPage and the attributes of a script written again', () => {
  const again = (text: string): string[] => only(text).scriptAgain

  it('names each of the four once, in the order the second copies are written, in any case', () => {
    expect(again('<script async async defer defer integrity="a" integrity="b" nonce="a" nonce="b">x</script>')).toEqual(['async', 'defer', 'integrity', 'nonce'])
    expect(again('<script nonce="a" ASYNC nonce="b" async async>x</script>')).toEqual(['nonce', 'async'])
    expect(again('<script defer defer defer>x</script>')).toEqual(['defer'])
    expect(again('<script defer integrity="a" nonce="n">x</script>')).toEqual([])
  })

  it('names none that no move takes off, and none written once beside one written twice', () => {
    expect(again('<script id="a" id="b" type="module" type="module" src="a" src="b" class="c" class="d">x</script>')).toEqual([])
    expect(again('<script defer async async>x</script>')).toEqual(['async'])
  })

  it('names them for a script of HTML only, and keeps the names of the on...= attributes apart', () => {
    expect(readPage('<svg><script defer defer>x</script></svg>').elements.flatMap((element) => element.scriptAgain)).toEqual([])
    expect(readPage('<div defer defer async async>x</div>').elements.flatMap((element) => element.scriptAgain)).toEqual([])
    const script = only('<script defer defer onclick="A()" onclick="B()">x</script>')
    expect(script.again).toEqual(['onclick'])
    expect(script.scriptAgain).toEqual(['defer'])
    expect(repeatedHandlers(script)).toEqual(['onclick'])
    expect(repeatedHandlers(only('<script defer defer>x</script>'))).toEqual([])
  })
})

describe('an attribute that is no event but is written like one', () => {
  // The parser lowers the letters A to Z only: the Kelvin sign (U+212A) is a letter of its own, so `onclic` and the Kelvin sign is no `onclick`, whatever `toLowerCase` makes of it.
  const KELVIN = 'onclicK'

  it('is no repeat of the event it looks like: the page\'s real onclick is moved, and nothing is said of a repeat', () => {
    const page = pageOf(`<button onclick="A()" ${KELVIN}="1" ${KELVIN}="2">x</button>`)
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files).toHaveLength(1)
    expect(fitted.files[0]?.text).toContain('A()')
    expect(fitted.findings).toEqual([hint('index.html', words.pageEarlyMoved(1, fitted.files[0]?.path ?? ''))])
    expect(fitted.text).not.toContain('onclick="A()"')
    expect(fitted.text).toMatch(new RegExp(`<button ${KELVIN}="1" onorivon="[0-9a-f]{16}" ${KELVIN}="2">x</button>`))
  })

  it('is read as a name that is no event', () => {
    expect(readPage(`<button onclick="A()" ${KELVIN}="1" ${KELVIN}="2">x</button>`).elements.flatMap((element) => element.again)).toEqual([])
    expect(readPage('<button onclick="A()" ONCLICK="B()">x</button>').elements.flatMap((element) => element.again)).toEqual(['onclick'])
  })
})
