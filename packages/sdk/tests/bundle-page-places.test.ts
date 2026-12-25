// What a page does for text placed in it (the visitor page's tags and its text for a visitor with no JavaScript): the text made from the
// folder the page's addresses resolve against, set on a line of its own, the page's meta policy, and a page that already holds the tags.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { problem, warning, hint } from '../src/findings.ts'
import * as words from '../src/words.ts'

const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'

describe('text made from the folder the page resolves its addresses against', () => {
  const folders = (page: string, path: string): string[] => {
    const seen: string[] = []
    fitPage(page, path, { aheadOfCode: (folder) => { seen.push(folder); return '<!--A-->' } })
    return seen
  }

  it('is asked once, for the page\'s own folder, and its text is placed as plain text is', () => {
    expect(folders('<head><title>t</title><script src="a.js"></script></head>', 'index.html')).toEqual([''])
    expect(folders('<head><title>t</title><script src="a.js"></script></head>', 'docs/guide/index.html')).toEqual(['docs/guide/'])
    expect(fitPage('<head><script src="a.js"></script></head>', 'docs/index.html', { aheadOfCode: (folder) => `<!--${folder}-->` }).text).toBe(`<head><!--docs/--><script src="a.js"></script>${LINK.replace('href="', 'href="../')}</head>`)
    expect(fitPage('<head><script src="a.js"></script></head>', 'index.html', { aheadOfCode: '<!--A-->' }).text).toBe(`<head><!--A--><script src="a.js"></script>${LINK}</head>`)
  })

  it('is asked for the folder a <base> that stands before the place leads to, and for the page\'s own when the <base> stands after it', () => {
    expect(folders('<head><base href="/"><title>t</title><script src="a.js"></script></head>', 'docs/index.html')).toEqual([''])
    expect(folders('<head><base href="sub/"><script src="a.js"></script></head>', 'docs/index.html')).toEqual(['docs/sub/'])
    expect(folders('<head><script src="a.js"></script><base href="/"></head>', 'docs/index.html')).toEqual(['docs/'])
  })

  it('is not asked for a page left as written, whose <base> leads outside the site', () => {
    expect(folders('<head><base href="https://cdn.example/"><script src="a.js"></script></head>', 'index.html')).toEqual([])
  })
})

describe('a page written on several lines', () => {
  const PAGE = '<!doctype html>\n<html>\n<head>\n  <meta charset="utf-8">\n  <title>t</title>\n  <link rel="stylesheet" href="a.css">\n  <script>go()</script>\n</head>\n<body>\n<p>x</p>\n</body>\n</html>\n'

  it('gets the text ahead of the code on a line of its own, indented as the lines round it, and before the link to the manifest', () => {
    const { text } = fitPage(PAGE, 'index.html', { aheadOfCode: '<!--A-->' })
    expect(text).toContain('  <title>t</title>\n  <!--A-->\n  <link rel="stylesheet" href="a.css">\n')
    expect(text).toContain(`  <!--A-->\n  <link rel="stylesheet" href="a.css">\n  <script src="./inline.`)
  })

  it('keeps the line ends the page uses', () => {
    const crlf = fitPage(PAGE.replaceAll('\n', '\r\n'), 'index.html', { aheadOfCode: '<!--A-->' }).text
    expect(crlf).toContain('  <title>t</title>\r\n  <!--A-->\r\n  <link rel="stylesheet" href="a.css">\r\n')
    expect(crlf.replace(/\r\n/g, '')).not.toContain('\n')
  })

  it('gets the text for the body first in <body>, as it is given but for the white space at its two ends, which would be a text node of its own before the page\'s first node', () => {
    expect(fitPage(PAGE, 'index.html', { firstInBody: '<noscript>n</noscript>\n' }).text).toContain('<body><noscript>n</noscript>\n<p>x</p>')
    expect(fitPage(PAGE, 'index.html', { firstInBody: ' \t\r\n<noscript>n\n<b>m</b> </noscript>\f\n ' }).text).toContain('<body><noscript>n\n<b>m</b> </noscript>\n<p>x</p>')
    expect(fitPage('<body><p>x</p></body>', 'index.html', { firstInBody: '<noscript>n</noscript>\n' }).text).toContain('<body><noscript>n</noscript><p>x</p>')
  })
})

describe('the meta policy of a page that is given the text', () => {
  const policy = (content: string): string => `<head><meta http-equiv="Content-Security-Policy" content="${content}"><title>t</title></head>`
  const fit = (content: string, more: object = { loadsSheetAndImage: true }): ReturnType<typeof fitPage> => fitPage(policy(content), 'index.html', { aheadOfCode: '<!--A-->', ...more })

  it('gains a \'self\' in its script-src when only the scripts of the text need it, and the hint says so as it does for a script that moved', () => {
    const fitted = fit("script-src 'sha256-AB='")
    expect(fitted.text).toContain(`content="script-src 'self' 'sha256-AB='"`)
    expect(fitted.findings).toEqual([hint('index.html', words.pageMetaPolicyPatched(1))])
  })

  it('is left alone when it holds \'self\' already, holds no script-src, or text was given to no page', () => {
    expect(fit("script-src 'self'; style-src 'self'").findings).toEqual([])
    expect(fit("default-src 'self'").findings).toEqual([])
    expect(fitPage(policy("script-src 'sha256-AB='"), 'index.html').text).toContain(`content="script-src 'sha256-AB='"`)
  })

  it('is warned of when its script-src has \'strict-dynamic\', which ignores \'self\'', () => {
    expect(fit("script-src 'nonce-x' 'strict-dynamic'; style-src 'self'").findings).toEqual([warning('index.html', words.pageMetaPolicyStrictDynamic(1))])
  })

  it.each([
    ["script-src 'self'; style-src 'none'", ['style-src'], ['unstyled']],
    ["script-src 'self'; style-src 'sha256-AB='", ['style-src'], ['unstyled']],
    ["script-src 'self'; style-src-elem 'none'; style-src 'self'", ['style-src-elem'], ['unstyled']],
    ["script-src 'self'; img-src data:", ['img-src'], ['without its pictures']],
    ["script-src 'self'; style-src 'none'; img-src 'none'", ['style-src', 'img-src'], ['unstyled', 'without its pictures']],
    ["default-src 'none'; script-src 'self'", ['default-src'], ['unstyled', 'without its pictures']],
    ["default-src 'none'; script-src 'self'; style-src 'self'", ['default-src'], ['without its pictures']],
    ["DEFAULT-SRC 'none'; Script-Src 'self'", ['default-src'], ['unstyled', 'without its pictures']]
  ])('is not edited, and one warning names what the visitor page then lacks: %s', (content, directives, shows) => {
    const fitted = fit(content)
    expect(fitted.findings).toEqual([warning('index.html', words.pageMetaPolicyVisitor(1, directives, shows))])
    expect(fitted.text).toContain(`content="${content}"`)
  })

  it('says nothing of a stylesheet or an image when the text placed loads none, and for a policy that lets the site\'s own files in', () => {
    expect(fit("script-src 'self'; style-src 'none'; img-src 'none'", {}).findings).toEqual([])
    expect(fit("script-src 'self'; style-src 'self'; img-src 'self'").findings).toEqual([])
    expect(fit("script-src 'self'; style-src *; img-src *").findings).toEqual([])
    expect(fit("script-src 'self'; frame-ancestors 'none'").findings).toEqual([])
  })

  it('says the sentence as a developer reads it', () => {
    expect(words.pageMetaPolicyVisitor(4, ['style-src'], ['unstyled'])).toBe("line 4: the style-src of this meta policy has no 'self', so the visitor page placed in this page shows unstyled: the policy was left as written, add 'self' to it")
    expect(words.pageMetaPolicyVisitor(4, ['style-src', 'img-src'], ['unstyled', 'without its pictures'])).toBe("line 4: the style-src and the img-src of this meta policy have no 'self', so the visitor page placed in this page shows unstyled and without its pictures: the policy was left as written, add 'self' to each")
  })
})

describe('a page that holds the tags already', () => {
  const TAGS = { aheadOfCode: '<!--A-->', firstInBody: '<!--B-->', placedScript: 'orivon-gate/gate.js' }

  it('is a problem, not given the text again, and the page is otherwise fitted as it would be', () => {
    const page = '<head><title>t</title><script src="../orivon-gate/core.js"></script><script src="../orivon-gate/gate.js"></script></head><body></body>'
    const fitted = fitPage(page, 'docs/index.html', TAGS)
    expect(fitted.findings).toEqual([problem('docs/index.html', words.pageVisitorTwice(1, 'orivon-gate/gate.js'))])
    expect(fitted.text).not.toContain('<!--')
  })

  it('is found by the file the script\'s address leads to from the folder that applies at that script, <base> and a root address included', () => {
    for (const [src, path] of [['orivon-gate/gate.js', 'index.html'], ['/orivon-gate/gate.js', 'docs/index.html'], ['./orivon-gate/../orivon-gate/gate.js', 'index.html'], ['../orivon-gate/gate.js?v=1', 'docs/index.html']] as const) {
      expect(fitPage(`<script src="${src}"></script>`, path, TAGS).findings, src).toEqual([problem(path, words.pageVisitorTwice(1, 'orivon-gate/gate.js'))])
    }
    expect(fitPage('<base href="/"><script src="orivon-gate/gate.js"></script>', 'docs/index.html', TAGS).findings).toEqual([problem('docs/index.html', words.pageVisitorTwice(1, 'orivon-gate/gate.js'))])
  })

  it('is not mistaken for a page with another script of a like name, of another host, or a page the options place nothing in', () => {
    for (const [page, path] of [['<script src="orivon-gate/core.js"></script>', 'index.html'], ['<script src="docs/orivon-gate/gate.js"></script>', 'index.html'], ['<script src="orivon-gate/gate.js"></script>', 'docs/index.html'], ['<script src="https://cdn.example/orivon-gate/gate.js"></script>', 'index.html']] as const) {
      expect(fitPage(page, path, TAGS).findings.filter((found) => found.level === 'problem'), page).toEqual([])
    }
    expect(fitPage('<script src="orivon-gate/gate.js"></script>', 'index.html').findings).toEqual([])
    expect(fitPage('<script src="orivon-gate/gate.js"></script>', 'index.html', { aheadOfCode: '<!--A-->' }).findings).toEqual([])
  })
})
