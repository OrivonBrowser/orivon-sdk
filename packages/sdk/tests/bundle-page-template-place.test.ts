// A template with no place for a script ahead of it. None was found: a parser reads a script written right before a template wherever it reads the template (the
// places tried are in `bundle-page-template.test.ts`), so `readPage` always gives an outermost template a place. The branch that says such an attribute instead of
// moving it is still held here, with a reader that gives no template a place, so that it is a warning and never a silent loss.
import { describe, expect, it, vi } from 'vitest'
import { warning } from '../src/findings.ts'
import * as words from '../src/words.ts'

vi.mock('../src/bundle/page-read.ts', async (original) => {
  const real = await original<typeof import('../src/bundle/page-read.ts')>()
  return {
    ...real,
    readPage: (text: string) => {
      const page = real.readPage(text)
      return { ...page, templated: page.templated.map((element) => ({ ...element, outer: { ...element.outer, anchor: undefined } })) }
    }
  }
})

const { fitPage } = await import('../src/bundle/page.ts')

const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
const HEAD = `<!doctype html>\n<html><head><title>t</title>${LINK}</head>\n<body>\n`

describe('an on... attribute inside a <template> that has no place for the early file ahead of it', () => {
  it('stays where it is written and is said, one warning each, in the words of a template a script copies', () => {
    const page = `${HEAD}<template><button onclick="a()">a</button>\n<i onkeydown="b()"></i></template>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toBe(page)
    expect(fitted.files).toEqual([])
    expect(fitted.findings).toEqual([
      warning('index.html', words.pageTemplateHandler(4, 'button', 'onclick')),
      warning('index.html', words.pageTemplateHandler(5, 'i', 'onkeydown'))
    ])
  })

  it('leaves the handlers of the rest of the page moved, as any, and says none of them', () => {
    const page = `${HEAD}<p onclick="p()">p</p>\n<template><button onclick="a()">a</button></template>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toContain('<p data-orivon-on="1">p</p>')
    expect(fitted.text).toContain('<template><button onclick="a()">a</button></template>')
    expect(fitted.findings.filter((finding) => finding.level === 'warning')).toEqual([warning('index.html', words.pageTemplateHandler(5, 'button', 'onclick'))])
    expect(fitted.findings.some((finding) => finding.what === words.pageTemplateRows(1))).toBe(false)
  })

  it('says a declared shadow root in its own words, whatever place it has', () => {
    const page = `${HEAD}<div><template shadowrootmode="open"><b onclick="a()"></b></template></div>\n</body></html>\n`
    expect(fitPage(page, 'index.html').findings).toEqual([warning('index.html', words.pageShadowHandler(4, 'b', 'onclick'))])
  })
})
