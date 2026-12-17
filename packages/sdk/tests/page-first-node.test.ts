// What `build` puts into a page adds no text before the page's own first node in `<head>` and in `<body>`. A framework that hydrates
// `<body>` (React in a Next.js page) reads its children one by one, skips an element it did not write and stops at a text node it
// did not write: the whole document is then drawn again, with `Minified React error #418` in the console. The visitor page's
// `<noscript>` is the one thing placed first in `<body>`, and the text it is made of ends in a newline the page never had.
// The rows read the first node of each of the two that is the page's own, in the page as it was written and as it is fitted; and, where the environment
// names a `node_modules` that holds the template's packages (`ORIVON_SDK_FIXTURE_MODULES`), in a page of each template as its build wrote it and as `build` fitted it.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'parse5'
import type { DefaultTreeAdapterMap } from 'parse5'
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { visitorOptions } from '../src/bundle/visitor.ts'
import { installedTemplate, templateNeeds, withPackages } from './docs-pages-checks.ts'
import { runCli, templateDir } from './docs-pages-support.ts'

type Node = DefaultTreeAdapterMap['node']
type Element = DefaultTreeAdapterMap['element']

/** What a node is, for a comparison: an element by its name, text and a comment by what they hold. */
const describeNode = (node: Node): string => {
  if (node.nodeName === '#text') return `text ${JSON.stringify((node as DefaultTreeAdapterMap['textNode']).value)}`
  if (node.nodeName === '#comment') return `comment ${JSON.stringify((node as DefaultTreeAdapterMap['commentNode']).data)}`
  return `<${node.nodeName}>`
}

const textOf = (node: Node): string => ('childNodes' in node ? node.childNodes.map(textOf).join('') : node.nodeName === '#text' ? (node as DefaultTreeAdapterMap['textNode']).value : '')
const attribute = (element: Element, name: string): string => element.attrs.find((one) => one.name === name)?.value ?? ''

/** Whether the node is one `build` puts into a page: the visitor page's text for a visitor with no JavaScript, the link to the manifest, a script of `orivon-gate/`, and the early file. */
function isPlaced (node: Node): boolean {
  if (!('attrs' in node)) return false
  if (node.nodeName === 'noscript') return textOf(node).includes('You are accessing a Web3site')
  if (node.nodeName === 'link') return attribute(node, 'rel') === 'orivon-manifest'
  return node.nodeName === 'script' && /(?:^|\/)orivon-gate\/|\.early\.[0-9a-f]{12}\.js$/.test(attribute(node, 'src'))
}

/** The first node of `<head>` and of `<body>` of `html` that `build` did not put there, as `describeNode` says it. */
function firstOwn (html: string): { head: string, body: string } {
  const document = parse(html)
  const root = document.childNodes.find((node): node is Element => node.nodeName === 'html')
  const section = (name: string): string => {
    const element = root?.childNodes.find((node): node is Element => node.nodeName === name)
    const first = element?.childNodes.find((node) => !isPlaced(node))
    return first === undefined ? 'nothing' : describeNode(first)
  }
  return { head: section('head'), body: section('body') }
}

/** The first nodes the page has as written, then as `build` fits it. */
function before (page: string, path = 'index.html'): { written: ReturnType<typeof firstOwn>, fitted: ReturnType<typeof firstOwn> } {
  return { written: firstOwn(page), fitted: firstOwn(fitPage(page, path, visitorOptions({ mode: 'page' })).text) }
}

/** The page in the shape each framework writes it. */
const PAGES: Readonly<Record<string, string>> = {
  'Next.js, every tag on one line': '<!DOCTYPE html><html lang="en"><head><meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><link rel="stylesheet" href="/_next/static/a.css"/><script src="/_next/static/a.js" async=""></script><title>t</title></head><body><div hidden=""><!--$--><!--/$--></div><script>self.__next_f=[]</script></body></html>',
  'Vite, the page of React, Vue and Svelte': '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <title>t</title>\n    <script type="module" crossorigin src="./assets/index.js"></script>\n  </head>\n  <body>\n    <div id="root"></div>\n  </body>\n</html>\n',
  'a page with a tab, a body attribute and a wrapper': '<!doctype html>\n<html>\n\t<head>\n\t\t<meta charset="utf-8" />\n\t\t<link rel="stylesheet" href="a.css">\n\t</head>\n\t<body data-sveltekit-preload-data="hover">\n\t\t<div style="display: contents">x</div>\n\t</body>\n</html>',
  'a comment first in the body': '<!doctype html><html><head><title>t</title></head><body><!-- app --><div id="app"></div></body></html>',
  'text first in the body': '<!doctype html><html><head><title>t</title></head><body>plain words<div id="app"></div></body></html>',
  'line ends of CRLF': '<!doctype html>\r\n<html>\r\n<head>\r\n<title>t</title>\r\n<script src="a.js"></script>\r\n</head>\r\n<body>\r\n<div id="app"></div>\r\n</body>\r\n</html>\r\n',
  'no <body> tag': '<!doctype html><html><head><title>t</title><script src="a.js"></script></head><div id="app"></div></html>',
  'a body that is empty': '<!doctype html><html><head><title>t</title></head><body></body></html>'
}

describe('the first node of <head> and of <body> that is the page\'s own', () => {
  it.each(Object.entries(PAGES))('stays the first after the visitor page is placed in %s', (_shape, page) => {
    const { written, fitted } = before(page)
    expect(fitted).toEqual(written)
  })

  it('is the element a Next.js page starts its body with, not the newline the visitor text ends in', () => {
    const fitted = fitPage(PAGES['Next.js, every tag on one line'] as string, 'index.html', visitorOptions({ mode: 'page' })).text
    expect(fitted).toMatch(/<body><noscript>[^]*<\/noscript><div hidden="">/)
  })

  it('is the page\'s own text after the visitor text in a page that writes a newline there: the page\'s newline, once', () => {
    const fitted = fitPage(PAGES['Vite, the page of React, Vue and Svelte'] as string, 'index.html', visitorOptions({ mode: 'page' })).text
    expect(fitted).toMatch(/<body><noscript>[^]*<\/noscript>\n {4}<div id="root">/)
  })

  it('stays so in a page that is fitted a second time, which places nothing again', () => {
    const page = PAGES['Next.js, every tag on one line'] as string
    const once = fitPage(page, 'index.html', visitorOptions({ mode: 'page' }))
    expect(fitPage(once.text, 'index.html', visitorOptions({ mode: 'page' })).text).toBe(once.text)
  })
})

/** The page of the template for `framework` in `language`, as the template writes it. */
const pageOf = (framework: string, language: 'ts' | 'js'): { file: string, text: string } => {
  const folder = templateDir(framework, language)
  const file = (JSON.parse(readFileSync(join(folder, 'template.json'), 'utf8')) as { page: string }).page
  return { file, text: readFileSync(join(folder, file), 'utf8') }
}

/** The pages (`.html`) under `dir`, as paths from it. */
const pagesUnder = (dir: string, at = ''): string[] =>
  readdirSync(join(dir, at), { withFileTypes: true }).flatMap((entry) => {
    const path = at === '' ? entry.name : `${at}/${entry.name}`
    return entry.isDirectory() ? pagesUnder(dir, path) : path.endsWith('.html') ? [path] : []
  })

describe('a page of each template, as its build wrote it and as build fitted it', () => {
  const combos = ['react', 'vue', 'svelte', 'next'].flatMap((framework) => (['ts', 'js'] as const).map((language) => [framework, language] as const))
  for (const [framework, language] of combos) {
    it(`${framework} in ${language}: the first node of <head> and of <body> that is the page's own is the same`, withPackages(templateNeeds(framework, false), async () => {
      const { file, text } = pageOf(framework, language)
      const dir = await installedTemplate(framework, language === 'js' ? 'js' : null, file, text)
      const built = await runCli(dir, ['build'], undefined, 280_000)
      expect(built.code, built.text).toBe(0)
      const raw = join(dir, '.orivon', 'raw')
      expect(existsSync(raw), 'the folder the framework wrote').toBe(true)
      const pages = pagesUnder(join(dir, 'dist')).filter((path) => existsSync(join(raw, path)))
      expect(pages).toContain('index.html')
      for (const path of pages) {
        expect(firstOwn(readFileSync(join(dir, 'dist', path), 'utf8')), path).toEqual(firstOwn(readFileSync(join(raw, path), 'utf8')))
      }
    }), 300_000)
  }
})
