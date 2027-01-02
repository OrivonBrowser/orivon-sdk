// An `<iframe>` whose page is in a `data:` address: `fitPage` writes that page in `srcdoc`, its classic scripts in files. A `data:` page has no origin and a
// `srcdoc` one has its parent's, so the first thing held here is that the frame is never written without a `sandbox` that leaves `allow-same-origin` out.
// What a browser then gives the frame is in `bundle-page-data-frame-browser.test.ts`.
import { describe, expect, it } from 'vitest'
import { fitPage, isInlineFile } from '../src/bundle/page.ts'
import { NO_ORIGIN_SANDBOX, allowingSelf } from '../src/bundle/page-data-frame.ts'
import { readPage } from '../src/bundle/page-read.ts'
import type { PageElement } from '../src/bundle/page-read.ts'
import * as words from '../src/words.ts'

const CODE = 'addEventListener("message", (e) => parent.postMessage(e.data, "*"))'
const dataOf = (html: string): string => `data:text/html,${encodeURIComponent(html)}`
const pageOf = (body: string): string => `<!doctype html>\n<html><head><link rel="orivon-manifest" href=".well-known/orivon.json"></head>\n<body>\n${body}\n</body></html>\n`
const frameWith = (attributes: string, inner = `<!doctype html><script>${CODE}</script>`): string => `<iframe id="f" src="${dataOf(inner)}"${attributes}></iframe>`
const frameOf = (html: string): PageElement => readPage(html).elements.find((element) => element.name === 'iframe') as PageElement
const tokensOf = (value: string | undefined): string[] => (value ?? '').split(/\s+/).filter((token) => token !== '')

describe('the scripts of a data: frame', () => {
  it('go into a file, and the frame holds the same page in srcdoc with the script by address', () => {
    const fitted = fitPage(pageOf(frameWith(' width="1"')), 'index.html')
    const [file] = fitted.files
    expect(file?.path).toMatch(/^frame\.[0-9a-f]{12}\.js$/)
    expect(file?.text).toBe(CODE)
    expect(isInlineFile(file?.path ?? '')).toBe(true)
    const frame = frameOf(fitted.text)
    expect(frame.attrs.has('src')).toBe(false)
    expect(frame.attrs.get('srcdoc')).toBe(`<!doctype html><script src="./${file?.path ?? ''}" referrerpolicy="no-referrer"></script>`)
    expect(frame.attrs.get('referrerpolicy')).toBe('no-referrer')
    expect(frame.attrs.get('width')).toBe('1')
    expect(fitted.findings.map((finding) => finding.what)).toContain(words.pageFrameMoved(4, 1))
    expect(fitPage(fitted.text, 'index.html')).toMatchObject({ text: fitted.text, files: [] })
  })

  it('is addressed as the other moved scripts are, from the folder of the page that holds the frame', () => {
    const fitted = fitPage(pageOf(`<script src="/app.js"></script>${frameWith('')}`), 'a/index.html')
    expect(fitted.files[0]?.path).toMatch(/^a\/frame\./)
    expect(frameOf(fitted.text).attrs.get('srcdoc')).toContain('src="/a/frame.')
  })

  it.each([
    ['no sandbox', ''],
    ['one that gives the origin', ' sandbox="allow-scripts allow-same-origin"'],
    ['one in capitals', ' SANDBOX="ALLOW-SCRIPTS ALLOW-SAME-ORIGIN"'],
    ['one written twice, the second giving the origin', ' sandbox="allow-scripts" sandbox="allow-scripts allow-same-origin"'],
    ['a srcdoc-shaped referrerpolicy and csp beside it', ' referrerpolicy="unsafe-url" csp="script-src \'unsafe-inline\'"']
  ])('stays a frame of no origin with %s', (_name, attributes) => {
    const fitted = fitPage(pageOf(frameWith(attributes)), 'index.html')
    const frame = frameOf(fitted.text)
    expect(frame.attrs.has('srcdoc')).toBe(true)
    expect(frame.attrs.has('sandbox')).toBe(true)
    expect(tokensOf(frame.attrs.get('sandbox')).map((token) => token.toLowerCase())).not.toContain('allow-same-origin')
    expect(tokensOf(frame.attrs.get('sandbox')).map((token) => token.toLowerCase())).toContain('allow-scripts')
    expect(frame.attrs.get('referrerpolicy')).toBe('no-referrer')
  })

  it('keeps the tokens the element had, and gives every other token to one that had none', () => {
    expect(frameOf(fitPage(pageOf(frameWith(' sandbox="allow-scripts allow-forms"')), 'index.html').text).attrs.get('sandbox')).toBe('allow-scripts allow-forms')
    expect(frameOf(fitPage(pageOf(frameWith('')), 'index.html').text).attrs.get('sandbox')).toBe(NO_ORIGIN_SANDBOX)
    expect(tokensOf(NO_ORIGIN_SANDBOX)).not.toContain('allow-same-origin')
    expect(tokensOf(NO_ORIGIN_SANDBOX)).not.toContain('allow-top-navigation')
  })

  it('reads a base64 address, and moves each script of the page', () => {
    const inner = '<script>one()</script><script type="text/javascript" async>two()</script>'
    const fitted = fitPage(pageOf(`<iframe src="data:text/html;base64,${Buffer.from(inner).toString('base64')}"></iframe>`), 'index.html')
    expect(fitted.files.map((file) => file.text)).toEqual(['one()', 'two()'])
    expect(frameOf(fitted.text).attrs.get('srcdoc')).not.toContain('async')
  })

  it('lets the site files through a policy the frame carries itself', () => {
    const policy = "default-src 'none'; script-src 'sha512-abc' 'unsafe-eval'"
    const meta = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'"><script>${CODE}</script>`
    const fitted = fitPage(pageOf(frameWith(` csp="${policy}"`, meta)), 'index.html')
    const frame = frameOf(fitted.text)
    expect(frame.attrs.get('csp')).toBe("default-src 'none'; script-src 'sha512-abc' 'unsafe-eval' 'self'")
    expect(frame.attrs.get('srcdoc')).toContain(`content="default-src 'none'; script-src 'unsafe-inline' 'self'"`)
  })

  it('grows only what governs a script', () => {
    expect(allowingSelf("default-src 'none'")).toBe("default-src 'none'; script-src 'self'")
    expect(allowingSelf("script-src-elem 'none'; script-src 'self'")).toBe("script-src-elem 'self'; script-src 'self'")
    expect(allowingSelf("img-src 'none'")).toBe("img-src 'none'")
    expect(allowingSelf("script-src 'self'")).toBe("script-src 'self'")
    expect(allowingSelf("script-src 'strict-dynamic' 'nonce-a'")).toBeUndefined()
  })

  it.each([
    ['no script', frameWith('', '<p>x</p>')],
    ['a module', frameWith('', '<script type="module">a()</script>')],
    ['a handler alone', frameWith('', '<p onclick="a()">x</p>')],
    ['a sandbox that runs no script', frameWith(' sandbox=""')],
    ['a base in the frame page', frameWith('', '<base href="https://example.com/"><script>a()</script>')],
    ['a policy no source can be added to', frameWith(' csp="script-src \'strict-dynamic\' \'nonce-a\'"')],
    ['a script with crossorigin', frameWith('', '<script crossorigin>a()</script>')],
    ['a frame in a template', `<template>${frameWith('')}</template>`],
    ['a srcdoc beside it', frameWith(' srcdoc="<p>x</p>"')]
  ])('leaves a frame with %s as written', (_name, body) => {
    const page = pageOf(body)
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toBe(page)
    expect(fitted.files).toEqual([])
  })

  it('still says what of the frame page does not move', () => {
    const fitted = fitPage(pageOf(frameWith('', '<script>a()</script><p onclick="b()">x</p><script type="module">c()</script>')), 'index.html')
    expect(fitted.files).toHaveLength(1)
    expect(fitted.findings.map((finding) => finding.what)).toContain(words.pageFrame(4, 'data', ['script', 'handler'], false))
  })

  it('is left, and said, for a caller that reads the page as written', () => {
    const page = pageOf(frameWith(''))
    const fitted = fitPage(page, 'index.html', { keepDataFrames: true })
    expect(fitted.text).toBe(page)
    expect(fitted.findings.map((finding) => finding.what)).toContain(words.pageFrame(4, 'data', ['script'], false))
  })
})
