// What docs/site-policy.md promises, held to the code it describes. The policy is read from the compatibility table (its script
// sources) and from the header's source the sync recorded; what `build` moves and what it leaves is asked of `fitPage` over one page
// that holds each thing, and the levels of `check` of the command; every finding the page names is quoted from the words that
// print it, so a changed word fails the page; and every warning of `build` is either named or left out with its reason. What the
// browsers did with each thing is not decided by this repository: the page says so, and this file holds that it says it as measured.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { markerOf } from '../src/bundle/page-handlers.ts'
import { fitPage, isInlineFile } from '../src/bundle/page.ts'
import { FRAME_DEPTH } from '../src/bundle/page-frame.ts'
import { loadCompat } from '../src/compat.ts'
import { warning } from '../src/findings.ts'
import type { CompatEntry } from '../src/compat.ts'
import * as buildWords from '../src/words/build.ts'
import * as words from '../src/words.ts'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { shortSha } from '../../../scripts/sync/source-file.ts'
import { anchorsOf, cleanUp, page, read, runCheck, section, sitePage } from '../../../scripts/docs-site-support.ts'
import { StandPage, written } from './page-stand-page.ts'

vi.setConfig({ testTimeout: 300_000 })
afterAll(cleanUp)

const PAGE = 'docs/site-policy.md'
const NEWEST = loadCompat().at(-1) as CompatEntry
/** The source of the header Orivon serves a registered site's pages with, as the sync recorded it for the Orivon this SDK is synced to. */
const HEADER = readFileSync(join(REPO_ROOT, 'scripts/sync/compat-inputs', shortSha(NEWEST.commit), 'csp.ts'), 'utf8')
const LEAVES = '(site-policy.md#what-build-leaves-and-says)'
/** Text as a page and the words that say the same thing compare it: no code marks, one space between words, no case. */
const plain = (text: string): string => text.replaceAll('`', '').replace(/\s+/g, ' ').toLowerCase()
/** A sentence about a place, without the place. */
const tail = (what: string): string => what.replace(/^line \d+: /, '')

describe('site-policy.md, which Orivon it holds for', () => {
  it('opens with who it is for, and says which Orivon it holds for, what was measured and where, and that a development build of Orivon was run for what is refused and what runs', async () => {
    const text = await read(PAGE)
    expect(text.startsWith('# What Orivon runs in a page of a site\n\nFor a developer whose Web3site is built by a framework or written by hand, and who wants to know what a page of the installed site may run, what `orivon-sdk build` does about the rest, and what no tool says.\n')).toBe(true)
    expect(text).toContain('Everything here holds for the Orivon this SDK version is synced to ([versioning.md](versioning.md#the-orivon-it-is-synced-to)); no release of Orivon was run.')
    expect(text).toContain("each row below was opened in headless Chromium, Firefox and WebKit on Linux, a page as written and then under the policy a registered site's pages are served with, a site with no grant, and the three answered alike unless a row says. The rows of what is refused and of what runs were also opened in a development build of Orivon.")
    expect(anchorsOf(await page('versioning'))).toContain('the-orivon-it-is-synced-to')
  })

  it('says no release was run only while the Orivon this SDK is synced to is no release', () => {
    expect(loadCompat().at(-1)?.orivonVersion, `the synced Orivon is a release: the words that say "no release" of this page (${PAGE} among them) need a rewrite`).toBeNull()
  })

  it('has the sections it promises, in order', async () => {
    const text = await read(PAGE)
    expect([...text.matchAll(/^## (.+)$/gm)].map((match) => match[1])).toEqual(['The policy', 'What `build` moves', 'What `build` leaves, and says', 'What no tool says', 'What runs', 'What was not measured'])
  })
})

describe('site-policy.md, the policy', () => {
  it('lists the script sources the compatibility table records, and none that admits an inline script, a blob: or a data: script', async () => {
    const sources = NEWEST.pagePolicy?.scriptSources ?? []
    expect(sources).toEqual(["'self'", "'unsafe-eval'", "'wasm-unsafe-eval'"])
    for (const refused of ["'unsafe-inline'", 'blob:', 'data:']) expect(sources, refused).not.toContain(refused)
    expect(await read(PAGE)).toContain(`| \`script-src\` | \`${sources.join(' ')}\`: the site's own files, \`eval\` and WebAssembly, and no inline script, \`blob:\` or \`data:\` |`)
  })

  it('lists the other directives as the recorded source of the header writes them, and the four a grant adds servers to', async () => {
    const text = section(await read(PAGE), 'The policy')
    for (const [row, line] of [
      ["| `style-src` | `'self' 'unsafe-inline'` |", `"style-src 'self' 'unsafe-inline'"`],
      ["| `worker-src` | `'self' blob:` |", `"worker-src 'self' blob:"`],
      ["| `frame-src` | `'self' data: blob:` |", "directive('frame-src', withLocal)"],
      ["| `object-src` | `'none'` |", `"object-src 'none'"`],
      ["`default-src` is `'self'`", `"default-src 'self'"`]
    ] as const) {
      expect(text, row).toContain(row)
      expect(HEADER, line).toContain(line)
    }
    expect(HEADER).toContain(`const withLocal = ["'self'", ...LOCAL_SCHEMES]`)
    expect(HEADER).toContain("const LOCAL_SCHEMES = ['data:', 'blob:']")
    expect([...HEADER.matchAll(/directive\('([a-z-]+)', \[[^\]]*\.\.\.reach\]\)/g)].map((match) => match[1])).toEqual(['connect-src', 'img-src', 'font-src', 'media-src'])
    expect(text).toContain('The grants a person gives add servers to `connect-src`, `img-src`, `font-src` and `media-src` and to no other directive')
  })

  it('says a script, a style sheet and a frame of another host are never loaded, in the words of `check`, and `check` says the script as a problem and the other two as warnings', async () => {
    const text = plain(await read(PAGE))
    const said = words.reachNeverFromServer('fonts.acme.dev:443', 5, 'style sheet')
    expect(plain(said)).toContain('from its own files only, whatever capabilities.net declares')
    expect(text).toContain('from its own files only, whatever capabilities.net declares')
    expect(plain(words.pageRemoteScript(1, 'https://cdn.acme.dev/lib.js'))).toContain('loaded from another host')
    expect(text).toContain('loaded from another host')
    expect(await read(PAGE)).toContain('(site-checking.md#a-server-the-manifest-does-not-declare)')
  })
})

/** One page that holds everything `build` moves and everything it leaves and says, and a second whose `<base>` points outside the site. */
const SAMPLE = [
  '<!doctype html>', '<html>', '<head>',
  '<script type="importmap">{"imports":{}}</script>',
  '<script type="speculationrules">{}</script>',
  '<script>window.a = 1</script>',
  '<script type="module">window.b = 2</script>',
  '</head>', '<body>',
  '<button onclick="go()">x</button>',
  '<img src="x.png" onload="seen()">',
  '<a href="javascript:void(0)">x</a>',
  '<template><button onclick="go()">t</button><script>window.c = 3</script></template>',
  '<div><template shadowrootmode="open"><button onclick="go()">s</button></template></div>',
  '<svg><script>window.d = 4</script></svg>',
  '<script src="data:text/javascript,1"></script>',
  '<iframe srcdoc="<script>1</script>"></iframe>',
  '<object data="a.svg"></object>',
  '<embed src="a.svg">',
  '</body>', '</html>', ''
].join('\n')

/**
 * What `fitPage` says of `SAMPLE` for a thing it leaves, each as the words write it, with no line. The handler of a plain `<template>` is not here: it is moved, since a copy
 * a script puts in the page carries the marker the early file reads.
 */
const LEFT = [
  words.pageImportMap(0), words.pageSpeculationRules(0), words.pageJavascriptAddress(0, 'a', 'href'), words.pageShadowHandler(0, 'button', 'onclick'),
  words.pageTemplateScript(0, 'src'), words.pageSvgScript(0), words.pageDataScript(0, 'src'), words.pageFrame(0, 'srcdoc', ['script'], false), words.pageObject(0), words.pageEmbed(0)
].map(tail)

describe('site-policy.md, what `build` moves', () => {
  const fitted = fitPage(SAMPLE, 'index.html')

  it('moves a classic and a module script of HTML into files, and every on...= attribute of an element into one early file, whatever its event, and no file at the end of the body', () => {
    const names = fitted.files.map((file) => file.path)
    expect(names.filter(isInlineFile)).toHaveLength(2)
    expect(names.filter((name) => name.includes('.early.'))).toHaveLength(1)
    expect(names).toHaveLength(3)
    for (const gone of ['window.a = 1', 'window.b = 2', '<button onclick="go()">x</button>', 'onload="seen()"', '<button onclick="go()">t</button>']) expect(fitted.text, gone).not.toContain(gone)
    expect(fitted.text).toContain('<template><button onorivon=')
    const early = fitted.files.find((file) => file.path.includes('.early.'))?.text ?? ''
    for (const code of ['go()', 'seen()']) expect(early, code).toContain(code)
    expect(early.match(/go\(\)/g)).toHaveLength(1)
  })

  it('stands the early file ahead of the scripts of the page itself: the ones moved into files and the ones that name a file', () => {
    expect(fitted.text.indexOf('.early.'), 'the early tag').toBeGreaterThan(0)
    expect(fitted.text.indexOf('.early.')).toBeLessThan(fitted.text.indexOf('inline.'))
    const named = fitPage('<!doctype html>\n<html>\n<head>\n<script src="app.js"></script>\n</head>\n<body><button onclick="go()">x</button></body>\n</html>\n', 'index.html')
    expect(named.text.indexOf('.early.'), 'the early tag').toBeGreaterThan(0)
    expect(named.text.indexOf('.early.')).toBeLessThan(named.text.indexOf('app.js'))
  })

  it('moves an on...= attribute of the window, <html> or <head> into the same file, and the file stands in the head', () => {
    const window = fitPage('<!doctype html>\n<html onclick="a()">\n<head></head>\n<body onload="b()"><button onclick="c()">x</button></body>\n</html>\n', 'index.html')
    expect(window.files.map((file) => file.path.split('.').at(-3))).toEqual(['early'])
    const early = window.files[0]?.text ?? ''
    for (const code of ['a()', 'b()', 'c()']) expect(early, code).toContain(code)
    expect(window.text.indexOf('.early.')).toBeLessThan(window.text.indexOf('</head>'))
    expect(window.text).not.toContain('orivon-body-read')
  })

  it('says what a move changes in the words of the hints, and names the two reads of a moved script it hints at', async () => {
    const text = plain(await read(PAGE))
    // The row of HTML the site did not write is in the section the dev page holds.
    const dev = plain(section(await read('docs/site-dev.md'), 'What no tool says'))
    const where = (fragment: string): string => (['runs this page\'s handler of that value', 'HTML the site did not write'].includes(fragment) ? dev : text)
    for (const [fragment, said] of [
      ["this, event, the result and this.onload = null work; the attribute's scope (document, the form, the element as bare names) does not", words.pageEarlyMoved(1, 'x.js')],
      ['getAttribute and a selector on it find none, removeAttribute', words.pageEarlyMoved(1, 'x.js')],
      ['next script', words.pageEarlyMoved(1, 'x.js')],
      ['a copy a script puts in the page', words.pageEarlyMoved(1, 'x.js')],
      ['when that script ends', words.pageEarlyMoved(1, 'x.js')],
      ["runs this page's handler of that value", words.pageEarlyMoved(1, 'x.js')],
      ['HTML the site did not write', words.pageEarlyMoved(1, 'x.js')],
      ['for an event that leaves', words.pageTemplateRows(1)],
      ['it still names the script element, which now has a src and no text', words.pageCurrentScript(1)],
      ['import.meta.url now names the file the script was moved to', words.pageImportMeta(1)]
    ] as const) {
      expect(where(fragment), fragment).toContain(plain(fragment))
      expect(plain(said), fragment).toContain(plain(fragment))
    }
    expect(await read(PAGE)).toContain('(site-checking.md#what-build-fixes-by-itself)')
    // The hint's remedy for HTML the site did not write is the page's: a sanitizer, since the marker is no code the policy refuses.
    expect(plain(words.pageEarlyMoved(1, 'x.js'))).toContain('html the site did not write goes through a sanitizer first')
    expect(dev).toContain('a sanitizer removes it with the on...= attributes')
    expect(dev).toContain('so such html goes through one: the policy does not refuse onorivon')
  })

  it('says what the early file costs a page that adds and removes many elements, as measured, and what a page that redraws long lists can do', async () => {
    const text = plain(await read(PAGE))
    for (const part of [
      'the early file is told of each element a script adds or removes for as long as the page is open: 1,000 elements added and removed one by one took 2 to 5 times as long as on a page with no on...= attribute (the three engines, a loaded server).',
      'a page that redraws long lists can set its handlers with addEventListener and write no on...= attribute: it then has no early file.'
    ]) expect(text, part).toContain(plain(part))
  })

  it('has a folder with no build say each inline script and each on...= attribute as a problem, since nothing fits it', async () => {
    const { out } = await runCheck({ 'index.html': sitePage('<script>window.a = 1</script>', '<button onclick="go()">x</button>') })
    expect(out.find((line) => line.includes(tail(words.pageInlineScript(0, 'window.a = 1', false))))?.split(' ')[0]).toBe('problem')
    expect(out.find((line) => line.includes(tail(words.pageHandlerAttribute(0, 'button', 'onclick', false))))?.split(' ')[0]).toBe('problem')
    expect(await read(PAGE)).toContain('A project with no `build` is fitted by nothing: `check` says each inline script and each `on...=` attribute as a problem ([site-checking.md](site-checking.md#a-script-that-will-not-run)).')
  })

  it('marks the element of a moved handler with the attribute onorivon, which the page names: markup that keeps it runs this page\'s handler of that value with that element as this, and the same value under another name runs nothing', () => {
    const made = written('<body><button onclick="seen.push({ this: this })">x</button></body>')
    expect(made.text).toMatch(/<button onorivon="[0-9a-f]{16}">/)
    expect(made.text).not.toContain('data-orivon-on')
    const stand = new StandPage()
    stand.runScript(made.early)
    const kept = stand.element()
    kept.attributes.set('onorivon', made.markers[0] ?? '')
    const renamed = stand.element()
    renamed.attributes.set('data-orivon-on', made.markers[0] ?? '')
    stand.readParsed()
    kept.dispatch('click')
    renamed.dispatch('click')
    expect(stand.seen.map((ran) => ran.this)).toEqual([kept])
  })

  it('names the two rows as the page reads them, for `build` and for the proxy of `dev`', async () => {
    const text = section(await read(PAGE), 'What `build` moves')
    for (const part of [
      '`build` fits every HTML page, and `dev` fits each page its proxy passes on, so that these two run:',
      '| A `<script>` of HTML with its code in the page, classic or module | Moved into a file beside the page |',
      "| An `on...=` attribute of an element, of the window, `<html>` or `<head>`, one inside a `<template>` too | Moved into one early file, which runs ahead of the page's own scripts and sets it as the event handler of its element (`window.onload` for `<body onload>`) as the page reads the element, before the page's next script and its `readystatechange` and `DOMContentLoaded` listeners |"
    ]) expect(text, part).toContain(part)
    expect(await read('docs/site-dev.md')).toContain('fits each HTML page as `build` does')
  })

  it('says four things a script of the page does with a moved handler, and each is what the stand shows (the copies and the shadow tree are held beside them): the property reads as the handler, a listener runs after it, null stays, and window.onload = f replaces <body onload>', async () => {
    const paragraph = (await read(PAGE)).split('\n').find((line) => line.startsWith('A moved handler is its element')) ?? ''
    for (const clause of [
      'A script of the page reads `element.onclick` as the handler',
      'a listener it adds runs after the handler',
      '`onclick = null` stays',
      '`window.onload = f` replaces `<body onload>` as the attribute did',
      "A copy a script puts in the page (`cloneNode(true)`, then `append`, or a `<template>`'s content) has its handlers when that script ends, and each copy runs its own, an image's `load` and `error` included.",
      "An event a script fires at the element while the page is read (`document.getElementById('open').click()` at the end of a page of tabs) or at a copy runs the handler for that event and each later one.",
      'A copy put in an open shadow tree runs them for an event that leaves the tree, as a click does ([which do not](site-dev.md#what-no-tool-says)).'
    ]) expect(paragraph, clause).toContain(clause)
    expect(anchorsOf(await page('site-dev'))).toContain('what-no-tool-says')
    const files = written(`<html><head></head><body onload="siteMark('B')"><button onclick="siteMark('H')">a</button><button onclick="siteMark('x')">b</button></body></html>`)
    const stand = new StandPage()
    const letters: string[] = []
    stand.globals.siteMark = (letter: string): void => { letters.push(letter) }
    stand.runScript(files.early)
    stand.element(files.markers[0], { body: true })
    const first = stand.element(files.markers[1])
    const second = stand.element(files.markers[2])
    stand.script(() => {
      letters.push(typeof (first as unknown as { onclick: unknown }).onclick === 'function' ? 'f' : 'N')
      first.addEventListener('click', () => { letters.push('L') })
      ;(second as unknown as { onclick: unknown }).onclick = null
      ;(stand.window as unknown as { onload: unknown }).onload = () => { letters.push('W') }
    })
    stand.readParsed()
    stand.loaded()
    first.dispatch('click')
    second.dispatch('click')
    stand.window.dispatch('load')
    expect(letters.join('')).toBe('fHLW')
  })
})

describe('site-policy.md, scripts that run one after another', () => {
  const text = async (): Promise<string> => section(await page('site-policy'), 'What `build` moves').split('### Scripts that run one after another')[1] ?? ''
  const files = (between: string): number => fitPage(`<body><script>one(1)</script>${between}<script>two(2)</script></body>`, 'index.html').files.length

  it('names what ends a run and what a run steps over, as `fitPage` takes them', async () => {
    const said = await text()
    for (const [name, between] of [['a script that loads before the next', '<script src="a.js"></script>'], ['a style sheet', '<link rel="stylesheet" href="a.css">'], ['an element', '<p></p>'], ['text', 'x'], ['a block of data', '<script type="application/json">{}</script>']] as const) {
      expect(said, name).toContain(name)
      expect(files(between), name).toBe(2)
    }
    for (const [name, between] of [['whitespace', ' \n'], ['comments', '<!-- x -->'], ['async', '<script src="a.js" async></script>'], ['defer', '<script src="a.js" defer></script>'], ['type="module"', '<script type="module" src="a.js"></script>']] as const) {
      expect(said, name).toContain(name)
      expect(files(between), name).toBe(1)
    }
  })

  it('names what a script may not do to be one of a run, as `fitPage` takes it', async () => {
    const said = await text()
    for (const [name, code] of [['function', 'function f () {}'], ['let', 'let x = 1'], ['const', 'const x = 1'], ['var', 'var x = 1'], ['class', 'class X {}'], ['"use strict"', '"use strict"'], ['document.currentScript', 'document.currentScript'], ['document.write', 'document.write("")'], ['document.scripts', 'document.scripts'], ['a search for a `script` element', 'document.querySelector("script")']] as const) {
      expect(said, name).toContain(name)
      expect(fitPage(`<body><script>one(1)</script><script>${code}</script></body>`, 'index.html').files, name).toHaveLength(2)
    }
    expect(said).toContain('a module is a file of its own')
  })

  it('says the file is named by its text, holds each script in a block of its own and reports what one throws', async () => {
    const said = await text()
    expect(said).toContain('`inline.<12 hex digits of its text>.js`')
    expect(said).toContain('`reportError`')
    const [file] = fitPage('<body><script>one(1)</script><script>two(2)</script></body>', 'index.html').files
    expect(file?.path).toMatch(/^inline\.[0-9a-f]{12}\.js$/)
    expect(file?.text).toContain('catch (error) {\n  reportError(error)\n}')
  })
})

describe('site-policy.md, what `build` leaves, and says', () => {
  const fitted = fitPage(SAMPLE, 'index.html')

  it('leaves each of the ten as written and says each once, with its line, as a warning, and moves the handler of a template that a script copies', () => {
    const warned = fitted.findings.filter((finding) => finding.level === 'warning').map((finding) => tail(finding.what))
    expect([...warned].sort()).toEqual([...LEFT].sort())
    for (const kept of ['type="importmap"', 'type="speculationrules"', 'href="javascript:void(0)"', `<template><button onorivon="${markerOf([{ event: 'click', window: false, code: 'go()' }])}">t</button><script>window.c = 3</script></template>`, '<div><template shadowrootmode="open"><button onclick="go()">s</button></template></div>', '<svg><script>window.d = 4</script></svg>', 'src="data:text/javascript,1"', 'srcdoc="<script>1</script>"', '<object data="a.svg">', '<embed src="a.svg">']) expect(fitted.text, kept).toContain(kept)
  })

  it('leaves the frames of its row as written and says each: a page in a srcdoc, in a data: address or in a frame inside it as deep as the page says, and what a sandbox without allow-scripts leaves', () => {
    const warnings = (markup: string): string[] => fitPage(`<!doctype html><html><head></head><body>${markup}</body></html>`, 'index.html').findings.filter((finding) => finding.level === 'warning').map((finding) => tail(finding.what))
    const escape = (html: string): string => html.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    const inSrcdoc = (html: string, attributes = ''): string => `<iframe${attributes} srcdoc="${escape(html)}"></iframe>`
    const inData = (html: string, attributes = ''): string => `<iframe${attributes} src="data:text/html,${encodeURIComponent(html)}"></iframe>`
    expect(warnings(inSrcdoc('<script>a()</script>'))).toEqual([tail(words.pageFrame(0, 'srcdoc', ['script'], false))])
    expect(warnings(inData('<p onclick="a()">x</p>'))).toEqual([tail(words.pageFrame(0, 'data', ['handler'], false))])
    expect(warnings(inSrcdoc('<script src="data:text/javascript,a()"></script><embed src="a.svg">'))).toEqual([tail(words.pageFrame(0, 'srcdoc', ['data script', 'object'], false))])
    const nested = (frames: number): string => Array.from({ length: frames }).reduce<string>((html) => inSrcdoc(html), '<script>a()</script>')
    expect(warnings(nested(FRAME_DEPTH))).toEqual([tail(words.pageFrame(0, 'srcdoc', ['script'], true))])
    expect(warnings(nested(FRAME_DEPTH + 1))).toEqual([])
    expect(warnings(inSrcdoc('<script>a()</script><p onclick="a()">x</p><script src="data:text/javascript,a()"></script>', ' sandbox'))).toEqual([])
    expect(warnings(inData('<object data="a.svg"></object>', ' sandbox="allow-same-origin"'))).toEqual([tail(words.pageFrame(0, 'data', ['object'], false))])
  })

  it('leaves an on...= attribute whose code does not compile where it is written, says it once as a warning with its line, and moves the attributes beside it', async () => {
    const text = '<!doctype html>\n<html>\n<head></head>\n<body>\n<button id="a" onclick="go(">x</button>\n<button id="b" onclick="go()">y</button>\n</body>\n</html>\n'
    const fits = fitPage(text, 'index.html')
    expect(fits.text).toContain('onclick="go("')
    expect(fits.text).not.toContain('onclick="go()"')
    expect(fits.files.find((file) => file.path.includes('.early.'))?.text).not.toContain('go(\n')
    expect(fits.findings.filter((finding) => finding.level === 'warning').map((finding) => finding.what)).toEqual([words.pageHandlerNotCode(5, 'button', 'onclick')])
    const { out } = await runCheck({ 'index.html': sitePage('', '<button id="a" onclick="go(">x</button>') })
    expect(out.find((line) => line.includes(tail(words.pageHandlerNotCode(0, 'button', 'onclick'))))?.split(' ')[0]).toBe('warning')
  })

  it('says an on...= attribute of a later <body> tag once, as a warning with no line, leaves it where it is written, and has `check` say it as a warning', async () => {
    const link = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
    const later = `<!doctype html>\n<html lang="en">\n<head>\n<title>t</title>\n${link}\n</head>\n<body>\n<p>x</p>\n<body onload="siteMark('B')">\n<p>y</p>\n</body>\n</html>\n`
    const said = words.pageLateHandlers([{ element: 'body', attribute: 'onload' }])
    const fits = fitPage(later, 'index.html')
    expect(fits.findings).toEqual([warning('index.html', said)])
    expect(tail(said), 'names no line').toBe(said)
    expect(fits.files).toEqual([])
    expect(fits.text).toBe(later)
    const { out } = await runCheck({ 'index.html': sitePage('', `<p>x</p>\n<body onload="siteMark('B')">`) })
    expect(out.find((line) => line.includes(said))?.split(' ')[0]).toBe('warning')
  })

  it('leaves the first of an on...= attribute written more than once for an element in its tag, on one tag or on a second <body> tag, says it once with the line of the first as a warning, and has `check` say it as a warning', async () => {
    const link = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
    const head = `<!doctype html>\n<html lang="en">\n<head>\n<title>t</title>\n${link}\n</head>\n`
    for (const [page, element, attribute, line] of [
      [`${head}<body>\n<button onclick="a()" onclick="b()">x</button>\n</body>\n</html>\n`, 'button', 'onclick', 8],
      [`${head}<body onload="a()">\n<p>x</p>\n<body onload="b()">\n</body>\n</html>\n`, 'body', 'onload', 7]
    ] as const) {
      const fits = fitPage(page, 'index.html')
      expect(fits.findings, element).toEqual([warning('index.html', words.pageRepeatedHandlers([{ element, attribute, line }]))])
      expect(fits.files, element).toEqual([])
      expect(fits.text, element).toBe(page)
    }
    const said = words.pageRepeatedHandlers([{ element: 'button', attribute: 'onclick', line: 8 }])
    const { out } = await runCheck({ 'index.html': sitePage('', '<button onclick="a()" onclick="b()">x</button>') })
    expect(out.find((line) => line.includes(said))?.split(' ')[0]).toBe('warning')
  })

  it('leaves a page whose <base> points outside the site, and a script never closed, as written, and says so', () => {
    const base = fitPage('<!doctype html>\n<html>\n<head>\n<base href="https://elsewhere.example/">\n<script>window.a = 1</script>\n</head>\n<body><button onclick="go()">x</button></body>\n</html>\n', 'index.html')
    expect(base.files).toEqual([])
    expect(base.text).toContain('<script>window.a = 1</script>')
    expect(base.findings.map((finding) => tail(finding.what))).toEqual([tail(words.pageBaseOutside(0, 'https://elsewhere.example/'))])
    const open = fitPage('<!doctype html>\n<html>\n<head></head>\n<body><script>window.a = 1\n', 'index.html')
    expect(open.files).toEqual([])
    expect(open.findings.map((finding) => tail(finding.what))).toContain(tail(words.pageUnclosedScript(0)))
  })

  it('says `check` gives a problem, "will not run in Orivon", for each inline script and each on...= attribute of a page whose <base> leaves the site, a script that repeats an attribute the move takes off, an attribute written more than once and one on a later tag included, and says those three as warnings on a page `build` fits', async () => {
    const markup = '<p>x</p>\n<body onload="c()">\n<script defer defer>go()</script>\n<button onclick="a()" onclick="b()">x</button>'
    const left = (await runCheck({ 'index.html': sitePage('<base href="https://elsewhere.example/">', markup) })).out
    const fitted = (await runCheck({ 'index.html': sitePage('', markup) })).out
    const levelIn = (out: string[], said: string): string | undefined => out.find((line) => line.includes(said))?.split(' ')[0]
    for (const said of [tail(words.pageInlineScript(0, 'go()', false)), tail(words.pageHandlerAttribute(0, 'button', 'onclick', false)), tail(words.pageHandlerAttribute(0, 'body', 'onload', false))]) {
      expect(levelIn(left, said), said).toBe('problem')
      expect(plain(said), said).toContain('will not run in orivon')
    }
    expect(left.filter((line) => line.includes('written more than once') || line.includes('written on a later tag')), 'nobody says the three warnings on a page build cannot fit').toEqual([])
    for (const said of [words.pageRepeatedScriptAttributes(10, ['defer']), words.pageRepeatedHandlers([{ element: 'button', attribute: 'onclick', line: 11 }]), words.pageLateHandlers([{ element: 'body', attribute: 'onload' }])]) expect(levelIn(fitted, said), said).toBe('warning')
    expect(fitted.filter((line) => line.startsWith('problem')), 'a page build fits has no problem for the three').toEqual([])
    expect(section(await read(PAGE), 'What `build` leaves, and says')).toContain('- A `<base href>` that points outside the site: no relative address of the page can reach a file of the site, so the page was left as written, with nothing moved. On that page `check` gives a problem, "will not run in Orivon", for each `on...=` attribute and each inline script, an attribute written more than once or on a later tag and a script whose tag repeats `async`, `defer`, `integrity` or `nonce` included; on a page `build` fits, `check` says those three as the warnings above.')
  })

  it('has `check` say the import map and the script of another host as problems, and the other eight and the style sheet and the frame of another host as warnings', async () => {
    const head = '<script type="importmap">{"imports":{}}</script>\n<script type="speculationrules">{}</script>\n<script src="https://cdn.acme.dev/lib.js"></script>\n<link rel="stylesheet" href="https://fonts.acme.dev/css">'
    const body = SAMPLE.slice(SAMPLE.indexOf('<a href')).replace('</body>\n</html>\n', '') + '<iframe src="https://frames.acme.dev/"></iframe>'
    const { out } = await runCheck({ 'index.html': sitePage(head, body) })
    const levelOf = (said: string): string | undefined => out.find((line) => line.includes(tail(said)))?.split(' ')[0]
    expect(levelOf(words.pageImportMap(0))).toBe('problem')
    expect(levelOf(words.pageRemoteScript(0, 'https://cdn.acme.dev/lib.js'))).toBe('problem')
    for (const said of [...LEFT.slice(1), words.reachNeverFromServer('fonts.acme.dev:443', 0, 'style sheet'), words.reachNeverFromServer('frames.acme.dev:443', 0, 'frame')]) expect(levelOf(said), tail(said)).toBe('warning')
  })

  /** [what the page quotes, the warning it quotes it from, the words]: the fragment is in both, said alike. */
  const QUOTED: ReadonlyArray<readonly [string, string, string]> = [
    ['write the addresses of the modules in full', 'pageImportMap', words.pageImportMap(1)],
    ['use an event listener', 'pageJavascriptAddress', words.pageJavascriptAddress(1, 'a', 'href')],
    ['fix its code, or remove the attribute', 'pageHandlerNotCode', words.pageHandlerNotCode(1, 'button', 'onclick')],
    ['the policy of a registered site refuses them', 'pageSpeculationRules', words.pageSpeculationRules(1)],
    ['set the handler from a script, with addEventListener', 'pageShadowHandler', words.pageShadowHandler(1, 'button', 'onclick')],
    ['the browser makes its content the shadow tree of the element that holds it', 'pageShadowHandler', words.pageShadowHandler(1, 'button', 'onclick')],
    ["write the script in a file of the site and name it in the script's src", 'pageTemplateScript', words.pageTemplateScript(1, 'src')],
    ["write the script in a file of the site and name it in the script's href", 'pageSvgScript', words.pageSvgScript(1)],
    ['write the script in a file of the site and name that file in the src', 'pageDataScript', words.pageDataScript(1, 'src')],
    ["write the frame's page in a file of the site and name it in the src, so that build fits it as any page", 'pageFrame', words.pageFrame(1, 'srcdoc', ['script'], false)],
    ['show the file in an <iframe> or an <img>', 'pageFrame', words.pageFrame(1, 'srcdoc', ['object'], false)],
    ['show the file in an <iframe> or an <img>', 'pageObject', words.pageObject(1)],
    ['show the file in an <iframe> or an <img>', 'pageEmbed', words.pageEmbed(1)],
    ['the page was left as written', 'pageBaseOutside', words.pageBaseOutside(1, 'https://elsewhere.example/')],
    ['close it with </script>', 'pageUnclosedScript', words.pageUnclosedScript(1)],
    ['is not valid UTF-8 text, so it was left as written', 'pageNotUtf8', words.pageNotUtf8],
    ['gave it to the element it had made already', 'pageLateHandlers', words.pageLateHandlers([{ element: 'body', attribute: 'onload' }])],
    ["write it on the page's first <body> tag, or <html> tag, ahead of any content", 'pageLateHandlers', words.pageLateHandlers([{ element: 'body', attribute: 'onload' }])],
    ['a browser keeps the first and drops the rest', 'pageRepeatedHandlers', words.pageRepeatedHandlers([{ element: 'button', attribute: 'onclick', line: 1 }])],
    ['remove the others, and build then moves it', 'pageRepeatedHandlers', words.pageRepeatedHandlers([{ element: 'button', attribute: 'onclick', line: 1 }])],
    ['a browser keeps the first copy and drops the rest', 'pageRepeatedScriptAttributes', words.pageRepeatedScriptAttributes(1, ['defer'])],
    ['would then be the one a browser reads', 'pageRepeatedScriptAttributes', words.pageRepeatedScriptAttributes(1, ['async', 'integrity'])],
    ['remove the other copies, and build then moves it', 'pageRepeatedScriptAttributes', words.pageRepeatedScriptAttributes(1, ['nonce'])]
  ]
  const MOVED = ['pageEarlyMoved', 'pageTemplateRows', 'pageCurrentScript', 'pageImportMeta']

  it.each(QUOTED)('says "%s" as %s does', async (fragment, _name, said) => {
    expect(plain(section(await read(PAGE), 'What `build` leaves, and says')), 'the page lacks it').toContain(plain(fragment))
    expect(plain(said), 'the words lack it').toContain(plain(fragment))
  })

  it('names each warning of build the page names, and leaves out the rest with a reason, so that a new one is read before it is left out', () => {
    const LEFT_OUT: Readonly<Record<string, string>> = {
      pageFrameMoved: 'says what was moved, not what is refused: the row of a frame links what moves',
      pageManifestLinkElsewhere: 'about the link to the manifest, not about what the policy refuses',
      pageMetaPolicyPatched: "about a page's own <meta> policy, which build edits and site-checking.md says; none was opened together with the header",
      pageMetaPolicyStrictDynamic: "about a page's own <meta> policy, which build edits and site-checking.md says; none was opened together with the header",
      pageMetaPolicyUnpatched: "about a page's own <meta> policy, which build edits and site-checking.md says; none was opened together with the header",
      pageMetaPolicyVisitor: "about a page's own <meta> policy, which build edits and site-checking.md says; none was opened together with the header",
      pageVisitorTwice: 'about the visitor page, which visitor-page.md says',
      pageFileTaken: 'about a file of the visitor page, which visitor-page.md says'
    }
    const named = [...new Set([...QUOTED.map(([, name]) => name), ...MOVED])]
    expect(Object.keys(buildWords).filter((name) => name.startsWith('page')).sort()).toEqual([...named, ...Object.keys(LEFT_OUT)].sort())
    for (const reason of Object.values(LEFT_OUT)) expect(reason.length).toBeGreaterThan(30)
  })

  it('says each row of the table as it was measured, and where the table ends', async () => {
    const text = section(await read(PAGE), 'What `build` leaves, and says')
    for (const part of [
      '| An import map written in the page (`check`: a problem) | Refused |',
      '| A `javascript:` address in an `href`, an `action` or a `formaction` | Refused when followed |',
      '| An `on...=` attribute whose code does not compile, such as `onclick="go("` | Never runs: no engine makes a handler of it, with the policy or without |',
      '| Speculation rules written in the page | Refused |',
      '| An `on...=` attribute inside a `<template>` that declares a shadow root (`shadowrootmode` `open` or `closed`, on the template or on one that holds it) | Refused: no script copies the template, the browser makes its content the shadow tree of the element that holds it; a handler set on it with `addEventListener` runs |',
      '| A `<script>` with its code inside a `<template>` | Refused in a copy; one that names a file of the site runs |',
      '| The code of a `<script>` of an inline `<svg>` | Refused; one that names a file of the site in `href` runs |',
      '| A `<script>` whose address is a `data:` address | Refused |',
      `| An \`<iframe>\` whose page is in its \`srcdoc\`, in a \`data:\` address of its \`src\` or in a frame inside it (up to ${String(FRAME_DEPTH)} deep), and holds a script with its code, an \`on...=\` attribute, a script whose \`src\` is a \`data:\` address, an \`<object>\` or an \`<embed>\` | Refused ([\`data:\`](site-electron-source.md#a-data-frame)); under a \`sandbox\` without \`allow-scripts\` no script or handler runs as written and an \`<object>\` or an \`<embed>\` shows; a script that names a file of the site runs, and so does a frame whose \`src\` is a page of the site |`,
      '| An `<object data>` or an `<embed src>`, the site\'s own file included | Shows nothing; what is written inside the `<object>` is shown in its place; an `<iframe>` or an `<img>` of the same file shows it |',
      "| An `on...=` attribute of a second `<body>` or `<html>` tag, or of a `<body>` tag behind content that had opened the body (said with no line) | Refused: the browser gave it to the element it had made already, so the page's text has no place to move it from | write it on the page's first `<body>` tag, or `<html>` tag, ahead of any content |",
      '| An `on...=` attribute written more than once for one element (on one tag, or on a second `<body>` or `<html>` tag; with the line of the first) | Refused: a browser keeps the first and drops the rest, so the first is not moved | remove the others, and `build` then moves it |',
      '| A `<script>` with its code in the page whose tag writes `async`, `defer`, `integrity` or `nonce` more than once (`async` and `defer` of a classic script only; with the line of the script) | Refused: a browser keeps the first copy and drops the rest, so the script is not moved, since the next copy would then be the one a browser reads. Opened with `defer` and with `integrity` written twice, not with `async` or `nonce`, and in no development build of Orivon | remove the other copies, and `build` then moves it |',
      "A page's moved handlers are one file, so an attribute the build's Node compiles and a visitor's engine does not parse yet (`using`, measured in WebKit) stops every moved handler of the page in that engine, where the attribute as written would fail alone."
    ]) expect(text, part).toContain(part)
  })
})

describe('site-policy.md, what no tool says, and what runs', () => {
  it('keeps one sentence where what no tool says was, which links the section of the dev page that holds it, and keeps none of its rows', async () => {
    const stub = section(await read(PAGE), 'What no tool says')
    expect(stub.trim()).toBe('## What no tool says\n\nWhat a script makes while the page runs, which `build` and `check` cannot see, is in [what no tool says](site-dev.md#what-no-tool-says).')
    expect(anchorsOf(await page('site-dev'))).toContain('what-no-tool-says')
    expect(await read(PAGE)).not.toMatch(/innerHTML|cloneNode\(true\)\) that a script never|connectedCallback|DOMPurify/)
  })

  it('has the dev page hold the section after its bullets and before its footer, and say so in its opening sentence', async () => {
    const text = await read('docs/site-dev.md')
    const [title, , opening] = text.split('\n')
    expect(title).toBe('# Your dev server')
    expect(opening).toBe("For a developer whose Web3site is made by a framework's own build, this page says what `orivon-sdk dev` runs for it, what it prints, what it does not protect and what no tool says of a page that runs.")
    expect(text.indexOf('\n## What no tool says\n')).toBeGreaterThan(text.indexOf('- **No `dev` section** in a project with a build'))
    expect(text.indexOf('\n## What no tool says\n')).toBeLessThan(text.indexOf('\n---\n'))
    expect([...text.matchAll(/^## (.+)$/gm)].map((match) => match[1])).toEqual(['A project webpack or esbuild builds', 'What no tool says'])
    expect(text).toContain('Previous: [<- The commands of a site](cli-site.md) · See also: [The policy a page runs under](site-policy.md#the-policy)')
    expect(anchorsOf(await page('site-policy'))).toContain('the-policy')
  })

  it('says the seven things a script makes while the page runs, and that neither `build` nor `check` says them', async () => {
    const text = section(await read('docs/site-dev.md'), 'What no tool says')
    for (const part of [
      'A script makes these while the page runs:',
      '| An `on...=` attribute in markup a script writes (`innerHTML`, `insertAdjacentHTML`) | Refused: set the handler with `addEventListener` |',
      '| An event fired at a copy of an element (`cloneNode(true)`) that a script never puts in the page | Its `on...=` handler does not run: put the copy in the page first, or set the handler with `addEventListener` |',
      "| An event of a copy put in a shadow tree that the document does not hear: a click in a closed tree, and in an open one `load`, `error`, `change`, `submit`, `toggle` and a click made with `new Event('click')` | A moved `on...=` handler does not run: set the handler with `addEventListener` from the script that puts the copy in the tree |",
      '| Markup of another page of the site put in this one (an include, a swap of the body, a morph) | Its handler runs where this page holds the very same row; more in [a library that swaps or morphs pages](site-folder-pages.md#a-library-that-swaps-or-morphs-pages) |',
      "| `element.onclick` read in the very script that puts markup in the page, or in a custom element's `connectedCallback` as the page is read | `null`, and a listener added there runs before the handler; `onclick = null` that script sets on a copy does not stay. To give a copy no handler, set `onclick = null` in a microtask queued after it is in the page, or remove its `onorivon` attribute before |",
      '| HTML the site did not write that a script puts in the page | A moved handler finds its element by the attribute `onorivon`: markup that keeps it runs this page\'s handler of that value, with that element as `this`. A sanitizer removes it with the `on...=` attributes (DOMPurify 3.5.0 with its defaults in the three engines, `setHTML` in Chromium and Firefox), so such HTML goes through one: the policy does not refuse `onorivon` |',
      '| A dynamic `import()` of a `blob:` or a `data:` address | Refused; of a file of the site, it runs |',
      'Nothing in the built folder shows these, so `build` and `check` say neither.'
    ]) expect(text, part).toContain(part)
  })

  it('sends the row of another page\'s markup to the section that says the rest, which holds what the row held, and the section that holds it says none of it twice', async () => {
    const text = await read('docs/site-dev.md')
    const link = '(site-folder-pages.md#a-library-that-swaps-or-morphs-pages)'
    expect(text).toContain(link)
    expect(anchorsOf(await page('site-folder-pages'))).toContain('a-library-that-swaps-or-morphs-pages')
    const there = plain(section(await read('docs/site-folder-pages.md'), 'A library that swaps or morphs pages'))
    for (const sentence of [
      "its handler runs where this page holds the very same row, and another page's row runs nothing here, unless that page's early file was loaded (a library that merges the next page's head loads it)",
      'an element a library morphs stays in the page and takes the next page\'s attributes',
      "a <body> swapped in sets no handler of the window (onresize)"
    ]) expect(there, sentence).toContain(sentence)
    expect(plain(text), 'what moved is not said twice').not.toMatch(/an element a library morphs|swapped in sets no handler/)
  })

  it('says what ran under the policy, each held to a directive of the header', async () => {
    const text = section(await read(PAGE), 'What runs')
    for (const part of [
      '`eval`, `new Function` and a string given to `setTimeout`',
      'WebAssembly',
      'a worker from a file of the site, a module worker and a worker from a `blob:` address',
      'a `<style>` in the page and a `style` attribute',
      'an image from a `data:` address',
      'a `fetch` of a `data:` and of a `blob:` address',
      'a dynamic `import()` of a file of the site',
      'a frame from a `data:` address',
      'a frame from a `data:` address, but not a script or handler written in its page.',
      'A script in a `data:` frame names a file of the site by its whole address.',
      'A service worker from a file of the site runs: [site-publishing.md](site-publishing.md#a-service-worker).'
    ]) expect(text, part).toContain(part)
    for (const line of ["directive('img-src', [...withLocal", "directive('connect-src', [...withLocal", "directive('frame-src', withLocal)", `"worker-src 'self' blob:"`, `"style-src 'self' 'unsafe-inline'"`]) expect(HEADER, line).toContain(line)
  })
})

describe('site-policy.md, what was not measured', () => {
  it('lists what the measurement did not reach, and says nothing it did not show', async () => {
    const text = section(await read(PAGE), 'What was not measured')
    for (const part of [
      '- A release of Orivon: none was run. The development build that also opened those rows is not a release and not the commit this SDK is synced to; each read there as in the three engines.',
      '- Windows and macOS: every run was on Linux, with one version of each browser.',
      '- A PDF shown in a frame.',
      '- A `javascript:` address in the `src` of a frame or an `<embed>` or in the `data` of an `<object>`: `build` says it as any, and none was opened.',
      '- An `<object>` or an `<embed>` in a `sandbox` frame without `allow-same-origin`: none was opened.',
      "- A page's own `<meta>` policy together with the header.",
      '- An event other than a click in a closed shadow tree: the early file reads the path the event reports, which a closed tree hides, so none is expected to be heard.',
      '- A `<template>` that declares a shadow root where its host cannot hold one, which a browser reads as a plain template: `build` takes it as declaring one wherever it stands.',
    ]) expect(text, part).toContain(part)
    expect(text, "the service worker's two lines live in site-publishing.md").not.toMatch(/worker/)
  })
})

describe('the pages that point at site-policy.md', () => {
  it('has links that lead to headings that exist', async () => {
    const text = await read(PAGE)
    const links = [...text.matchAll(/\]\((?:([a-z-]+)\.md)?#([a-z0-9_-]+)\)/g)]
    expect(links.length).toBeGreaterThanOrEqual(5)
    for (const match of links) expect(match[1] === undefined ? anchorsOf(text) : anchorsOf(await page(match[1])), match[0]).toContain(match[2])
    for (const match of text.matchAll(/\]\(([a-z-]+)\.md\)/g)) expect(await read(`docs/${match[1] as string}.md`), match[0]).toContain('# ')
  })

  it('has site-checking.md say what `build` leaves in one sentence that links here, and cli-site.md link here from its bullet about a template that declares a shadow root', async () => {
    const checking = await read('docs/site-checking.md')
    expect(section(checking, 'What `build` fixes by itself')).toContain(`What it leaves as written, and what \`check\` makes of each, is in [what Orivon runs in a page]${LEAVES}.`)
    expect(checking).not.toContain('speculation rules written in the page')
    const bullet = (await read('docs/cli-site.md')).split('\n').find((line) => line.startsWith('- **An `on...=` attribute inside a `<template>` that declares a shadow root stays where it is written.**')) ?? ''
    expect(bullet).toContain(LEAVES)
  })

  it('has the skill list the page among the long form and point at it from the bullet about inline scripts, and the README list it', async () => {
    const skill = await read('skills/orivon-web3site/SKILL.md')
    expect(skill).toContain('`docs/site-checking.md`, `docs/site-policy.md`,')
    const bullet = skill.split('\n').find((line) => line.startsWith('- **No inline script once installed.**')) ?? ''
    expect(bullet).toContain('`docs/site-policy.md` lists what runs and what `build` leaves, and `docs/site-dev.md` what no tool sees')
    expect(await read('README.md')).toContain('[Checking a site](docs/site-checking.md), [what a page runs](docs/site-policy.md)')
  })
})
