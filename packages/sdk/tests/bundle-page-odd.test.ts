// fitPage on HTML a build or a person may write oddly: the page still comes back as the text it was plus the splices.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { readPage } from '../src/bundle/page-read.ts'
import { hint, warning } from '../src/findings.ts'
import * as words from '../src/words.ts'
import { FIXTURES } from './support.ts'

const scriptName = (text: string): string => `index.inline.${createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 12)}.js`
const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'

describe('text that only looks like a script', () => {
  it('is left alone inside a comment, a template, a textarea, a title, a style and a noscript', () => {
    const page = '<head><title><script>t()</script></title><style>/* <script>s()</script> */</style></head><body><!-- <script>c()</script> --><template><script>tpl()</script><p onclick="x()"></p></template><textarea><script>ta()</script></textarea><noscript><script>ns()</script></noscript></body>'
    const fitted = fitPage(page, 'index.html')
    const early = fitted.files.find((file) => file.path.includes('.early.'))?.path ?? ''
    const handlers = fitted.files.find((file) => file.path.includes('.handlers.'))?.path ?? ''
    expect(fitted.files.map((file) => file.path)).toEqual([early, handlers])
    // The handler of the <p> in the template is the one thing taken: the early file stands right ahead of the template, and the scripts and their text are untouched.
    expect(fitted.text).toBe(page
      .replace('</head>', `${LINK}</head>`)
      .replace('<template>', `<script src="./${early}"></script><template>`)
      .replace('<p onclick="x()">', '<p data-orivon-on="1">')
      .replace('</body>', `<script src="./${handlers}"></script></body>`))
    expect(fitted.findings).toEqual([warning('index.html', words.pageTemplateScript(1, 'src')), hint('index.html', words.pageEarlyMoved(1, early)), hint('index.html', words.pageTemplateRows(1))])
  })

  it('moves a script whose text mentions another script, and the whole text goes', () => {
    const body = '\n<!--\ndocument.write("<script>1<\\/script>")\nvar s = "</scr" + "ipt>"\n-->\n'
    const fitted = fitPage(`<head></head><script>${body}</script >`, 'index.html')
    expect(fitted.files).toEqual([{ path: scriptName(body), text: body }])
    expect(fitted.text).toBe(`<head>${LINK}</head><script src="./${scriptName(body)}"></script >`)
  })

  it('counts a character outside the basic plane as the browser does, so a splice lands where it should', () => {
    const fitted = fitPage('<p>\u{1F4A1} é</p><script>var é = "\u{1F4A1}"</script><p>\u{1F4A1}</p>', 'index.html')
    expect(fitted.files[0]?.text).toBe('var é = "\u{1F4A1}"')
    expect(fitted.text).toBe(`${LINK}<p>\u{1F4A1} é</p><script src="./${scriptName('var é = "\u{1F4A1}"')}"></script><p>\u{1F4A1}</p>`)
  })
})

describe('the shape of the file', () => {
  it('reads upper-case tags and attribute names, and writes the tag it found as it found it', () => {
    const fitted = fitPage('<HTML><HEAD></HEAD><BODY><SCRIPT TYPE="MODULE" ASYNC>a()</SCRIPT><IMG SRC=x ONERROR="e()"></BODY></HTML>', 'index.html')
    const early = fitted.files.find((file) => file.path.includes('.early.'))
    const handlers = fitted.files.find((file) => file.path.includes('.handlers.'))
    expect(fitted.files.map((file) => file.path.split('.')[1])).toEqual(['inline', 'early', 'handlers'])
    expect(fitted.text).toBe(`<HTML><HEAD>${LINK}</HEAD><BODY><SCRIPT TYPE="MODULE" ASYNC src="./${scriptName('a()')}"></SCRIPT><script src="./${early?.path ?? ''}"></script><IMG SRC=x data-orivon-on="1"><script src="./${handlers?.path ?? ''}"></script></BODY></HTML>`)
  })

  it('keeps a byte order mark first and does not count it as part of the page', () => {
    const fitted = fitPage('﻿<!doctype html><html><head></head><body><script>a()</script></body></html>', 'index.html')
    expect(fitted.text).toBe(`﻿<!doctype html><html><head>${LINK}</head><body><script src="./${scriptName('a()')}"></script></body></html>`)
    expect(fitPage('﻿<p>x', 'index.html').text).toBe(`﻿${LINK}<p>x`)
  })

  it('keeps its line ends, moves the script as written and counts a line as a browser does', () => {
    const page = '<!doctype html>\r\n<html>\r\n<head>\r\n  <script type="importmap">{}</script>\r\n  <script>\r\nvar a = `x\r\ny`\r\n</script>\r\n</head>\r\n</html>\r\n'
    const fitted = fitPage(page, 'index.html')
    const inner = '\r\nvar a = `x\r\ny`\r\n'
    expect(fitted.text).toBe(`<!doctype html>\r\n<html>\r\n<head>\r\n  <script type="importmap">{}</script>\r\n  <script src="./${scriptName(inner)}"></script>\r\n${LINK}\r\n</head>\r\n</html>\r\n`)
    expect(fitted.files).toEqual([{ path: scriptName(inner), text: inner }])
    expect(fitted.findings).toEqual([warning('index.html', words.pageImportMap(4))])
    expect(fitPage('<p>a</p>\r<script type="importmap">{}</script>', 'index.html').findings).toEqual([warning('index.html', words.pageImportMap(2))])
  })

  it('takes an attribute out of a tag without gluing what stood beside it, whatever the blanks were', () => {
    expect(fitPage('<img onerror="e()"src=x>', 'index.html').text).toMatch(/^<link[^>]*><script src="[^"]*"><\/script><img src=x data-orivon-on="1"><script src="[^"]*"><\/script>$/)
    expect(fitPage('<img src=a\n  onerror="e()"\n  alt=b\n>', 'index.html').text).toMatch(/^<link[^>]*><script src="[^"]*"><\/script><img src=a\n  alt=b data-orivon-on="1"\n><script src="[^"]*"><\/script>$/)
    expect(fitPage('<p\nonclick="a()"\n>x</p>', 'index.html').text).toMatch(/^<link[^>]*><script src="[^"]*"><\/script><p data-orivon-on="1"\n>x<\/p>/)
    expect(fitPage('<script\n  async\n  nonce="x"\n>run()</script>', 'index.html').text).toMatch(/^<script src="\.\/index\.inline\.[0-9a-f]{12}\.js"\n><\/script><link/)
  })

  it('does not trip on a document with no html, head or body, nor on text that is not a page, and a second pass leaves it', () => {
    for (const page of ['', ' ', 'text only', '<<<>>>', '</script>', '\u0000<script>a()</script>', '<html><html><head><head><body><body>', '<table><script>a()</script><tr onclick="b()"><td>x</table>']) {
      const fitted = fitPage(page, 'x/index.html')
      const again = fitPage(fitted.text, 'x/index.html')
      expect(again.text, page).toBe(fitted.text)
      expect(again.files, page).toEqual([])
    }
  })

  it('does not trip on a page that ends inside a tag, a comment or a script', () => {
    for (const page of ['<script', '<script>', '<head', '<!--', '<p onclick="', '<p onclick="a()"', '<style>a{', '<textarea>', '<![CDATA[', '<!doctype']) {
      expect(typeof fitPage(page, 'index.html').text, page).toBe('string')
    }
  })
})

describe('a second pass', () => {
  const pages = readdirSync(join(FIXTURES, 'site-outputs'), { recursive: true, encoding: 'utf8' }).map((path) => path.replaceAll('\\', '/')).filter((path) => path.endsWith('.html'))

  it.each(pages)('over its own result changes nothing and writes nothing: %s', (page) => {
    const text = readFileSync(join(FIXTURES, 'site-outputs', page), 'utf8')
    const first = fitPage(text, page.slice(page.indexOf('/') + 1))
    const second = fitPage(first.text, page.slice(page.indexOf('/') + 1))
    expect(second.text).toBe(first.text)
    expect(second.files).toEqual([])
    expect(second.findings.filter((finding) => finding.level === 'hint')).toEqual([])
  })

  it('is the same bytes on every run, whatever the order the scripts were found in', () => {
    const page = '<script>b()</script><script>a()</script><script>b()</script>'
    expect(fitPage(page, 'index.html')).toEqual(fitPage(page, 'index.html'))
    expect(fitPage(page, 'index.html').files.map((file) => file.text)).toEqual(['b()', 'a()'])
  })

  it('reports no hint twice for a script it already moved', () => {
    const first = fitPage('<script>var s = document.currentScript</script>', 'index.html')
    expect(first.findings).toEqual([hint('index.html', words.pageCurrentScript(1))])
    expect(fitPage(first.text, 'index.html').findings).toEqual([])
  })
})

describe('an element the parser copies', () => {
  // A formatting element still open when a paragraph starts (`<b>` before the second `<p>`) is made again in the new paragraph, from the same tag: the copy has the
  // place and the attributes of the tag that was written, and the source holds that tag once.
  const HEAD = `<!doctype html>\n<html><head><title>t</title>${LINK}</head>\n<body>\n`

  it('is read once, whether it is in the page or in the content of a template', () => {
    const page = readPage(`${HEAD}<p><b onclick="a()">x<p>y</p><template><p><i onclick="b()">x<p>y</template>\n</body></html>\n`)
    expect(page.elements.filter((element) => element.name === 'b')).toHaveLength(1)
    expect(page.templated.filter((element) => element.name === 'i')).toHaveLength(1)
    expect(page.elements.filter((element) => element.name === 'p')).toHaveLength(2)
  })

  it('has its attribute moved once, from the tag that was written: one marker, one row, and no two edits of the same bytes', () => {
    const page = `${HEAD}<p><b onclick="a()">x<p>y</p>\n</body></html>\n`
    const fitted = fitPage(page, 'index.html')
    const early = fitted.files.find((file) => file.path.includes('.early.'))
    expect(fitted.text).toContain(`<p><script src="./${early?.path ?? ''}"></script><b data-orivon-on="1">x<p>y</p>`)
    expect(fitted.text).not.toContain('onclick')
    expect(early?.text.match(/\[\d+, "click"/g)).toEqual(['[1, "click"'])
    expect(fitted.findings).toEqual([hint('index.html', words.pageEarlyMoved(1, early?.path ?? ''))])
    expect(fitPage(fitted.text, 'index.html').findings).toEqual([])
  })

  it('has its attribute in a template moved once as well, and said once when the template declares a shadow root', () => {
    const inside = (open: string, close: string): string => `${HEAD}${open}<p><b onclick="a()">x<p>y${close}\n</body></html>\n`
    const moved = fitPage(inside('<template>', '</template>'), 'index.html')
    expect(moved.text).toContain('<template><p><b data-orivon-on="1">x<p>y</template>')
    expect(moved.findings.map((finding) => finding.level)).toEqual(['hint', 'hint'])
    const declared = fitPage(inside('<div><template shadowrootmode="open">', '</template></div>'), 'index.html')
    expect(declared.files).toEqual([])
    expect(declared.findings).toEqual([warning('index.html', words.pageShadowHandler(4, 'b', 'onclick'))])
  })
})
