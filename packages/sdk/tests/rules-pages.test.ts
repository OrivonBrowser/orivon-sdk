// pageRules: every page of a site folder against the policy Orivon serves a registered site's pages with, on the committed trees
// shaped like what framework builds write (as written, and after `fitTree`) and on small pages written for one finding each.
import { cpSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { fitTree } from '../src/bundle/tree.ts'
import { loadCompat, nameOf } from '../src/compat.ts'
import type { CompatEntry } from '../src/compat.ts'
import type { ProjectSettings } from '../src/project.ts'
import { hint, problem, warning } from '../src/findings.ts'
import type { Finding } from '../src/findings.ts'
import type { Context } from '../src/rules/context.ts'
import { MOST_OF_A_KIND, MOST_PAGES_WITHOUT_LINK, pageRules } from '../src/rules/pages.ts'
import { diskSite } from '../src/site.ts'
import type { Site } from '../src/site.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'
import { CONFIG, FIXTURES, REAL, memorySite } from './support.ts'

const OWN_FILES = ["'self'", "'unsafe-eval'", "'wasm-unsafe-eval'"]
const TARGET: CompatEntry = { ...REAL, pagePolicy: { scriptSources: OWN_FILES } }
const BUILT: ProjectSettings = { ...CONFIG, build: { command: 'npm run build', output: 'dist' } }
const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'

function over (site: Site, target: CompatEntry = TARGET, config: ProjectSettings = CONFIG): Context {
  return { manifest: {}, site, config, target, entries: [target], definedHere: new Set() }
}
const findings = (files: Record<string, string | Buffer>, target?: CompatEntry, config?: ProjectSettings): Finding[] => pageRules(over(memorySite(files), target, config))
const page = (body: string, head = ''): string => `<!doctype html>\n<html>\n<head>\n<title>t</title>\n${LINK}\n${head}</head>\n<body>\n${body}</body>\n</html>\n`

const inline = (line: number, start: string, built = false): Finding => problem('index.html', words.pageInlineScript(line, start, built))
const handler = (line: number, element: string, attribute: string, built = false): Finding => problem('index.html', words.pageHandlerAttribute(line, element, attribute, built))
const noLink = (path: string): Finding => hint(path, words.pageNoManifestLink(`<link rel="orivon-manifest" href="${'../'.repeat(path.split('/').length - 1)}.well-known/orivon.json">`))

/** The committed tree `name`, read from where it is. */
const tree = (name: string): Site => diskSite(join(FIXTURES, 'site-outputs', name))

/** A new folder holding `name` after `fitTree`. */
function fitted (name: string): Site {
  const root = temporary()
  cpSync(join(FIXTURES, 'site-outputs', name), root, { recursive: true })
  fitTree(root)
  return diskSite(root)
}

describe('the committed trees as written', () => {
  it('has nothing to say of a build that already fits but that its pages carry no link to the manifest, which only a project with no build is told', () => {
    expect(pageRules(over(tree('vite')))).toEqual([noLink('index.html')])
    expect(pageRules(over(tree('vite'), TARGET, BUILT))).toEqual([])
  })

  it('names each inline script a Next export writes into every page, with its line, and the link none of them has', () => {
    const found = pageRules(over(tree('next-export')))
    const starts = ['self.__next_f=self.__next_f||[]', 'self.__next_f.push([1,"0:[\\"$\\",\\"main\\"...', 'self.__next_f.push([1,"done"])']
    const at = (path: string): Finding[] => starts.map((start) => ({ ...inline(1, start), file: path }))
    expect(found).toEqual([...at('about/index.html'), ...at('docs/guide/index.html'), ...at('index.html'), noLink('about/index.html'), noLink('docs/guide/index.html'), noLink('index.html')])
  })

  it('says run the build again, not move the script, for a folder a build wrote', () => {
    expect(pageRules(over(tree('next-export'), TARGET, BUILT)).filter((one) => one.file === 'index.html')).toEqual(['self.__next_f=self.__next_f||[]', 'self.__next_f.push([1,"0:[\\"$\\",\\"main\\"...', 'self.__next_f.push([1,"done"])'].map((start) => inline(1, start, true)))
  })

  it('says move the script, not run the build again, for a built page the build cannot fit: its base points outside the site', () => {
    const text = page('<script>run()</script>\n<button onclick="go()">go</button>\n', '<base href="https://elsewhere.example/">\n')
    const fits = fitPage(text, 'index.html')
    expect(fits.files).toEqual([])
    const said = fits.findings.find((one) => one.level === 'warning')
    expect(said?.what).toContain('<base')
    const expected = [inline(9, 'run()'), handler(10, 'button', 'onclick'), warning('index.html', said?.what ?? '')]
    expect(findings({ 'index.html': text }, TARGET, BUILT)).toEqual(expected)
    expect(findings({ 'index.html': text })).toEqual(expected)
  })

  it('says run the build again for a built page only when the build would move something on it', () => {
    expect(fitPage(page('<script>run()</script>\n'), 'index.html').files).not.toEqual([])
    expect(findings({ 'index.html': page('<script>run()</script>\n') }, TARGET, BUILT)).toEqual([inline(8, 'run()', true)])
    expect(findings({ 'index.html': page('<script>run()</script>\n', '<base href="https://elsewhere.example/">\n') }, TARGET, BUILT).filter((one) => one.level === 'problem')).toEqual([inline(9, 'run()')])
  })

  it('says attach the handler, not run the build again, for a built page\'s attribute that is not code, which a build leaves where it is written, and says the build run again for the one beside it', () => {
    const text = page('<script>run()</script>\n<button onclick="go()">go</button>\n<button onclick="go(">bad</button>\n')
    const fits = fitPage(text, 'index.html')
    expect(fits.files).not.toEqual([])
    const said = fits.findings.filter((one) => one.level === 'warning').map((one) => warning('index.html', one.what))
    expect(said).toEqual([warning('index.html', words.pageHandlerNotCode(10, 'button', 'onclick'))])
    expect(findings({ 'index.html': text }, TARGET, BUILT)).toEqual([inline(8, 'run()', true), handler(9, 'button', 'onclick', true), handler(10, 'button', 'onclick'), ...said])
    expect(findings({ 'index.html': text })).toEqual([inline(8, 'run()'), handler(9, 'button', 'onclick'), handler(10, 'button', 'onclick'), ...said])
  })

  it('says the same of an attribute inside a <template>: run the build again for one that is code, attach the handler for one that is not', () => {
    const text = page('<script>run()</script>\n<template><button onclick="go()">go</button><button onclick="go(">bad</button></template>\n')
    const said = fitPage(text, 'index.html').findings.filter((one) => one.level === 'warning').map((one) => warning('index.html', one.what))
    expect(said).toEqual([warning('index.html', words.pageHandlerNotCode(9, 'button', 'onclick'))])
    expect(findings({ 'index.html': text }, TARGET, BUILT)).toEqual([inline(8, 'run()', true), handler(9, 'button', 'onclick', true), handler(9, 'button', 'onclick'), ...said])
  })

  it('says nothing of the marker of a built page, for a folder a build wrote or for one it did not: onorivon is named on... and is no handler, so no rule reads it as code', () => {
    const made = fitPage(page('<button onclick="go()">go</button>\n<template><i onclick="t()"></i></template>\n'), 'index.html')
    expect(made.text.match(/ onorivon="[0-9a-f]{16}"/g)).toHaveLength(2)
    const files = { 'index.html': made.text, ...Object.fromEntries(made.files.map((file) => [file.path, file.text])) }
    expect(findings(files, TARGET, BUILT)).toEqual([])
    expect(findings(files)).toEqual([])
    expect(findings({ 'index.html': page('<p onorivon="abc123">x</p>\n<template shadowrootmode="open"><i onorivon="9"></i></template>\n') }, TARGET, BUILT)).toEqual([])
  })

  it('names an on... attribute with its element, its event and its line, on a stylesheet link as well as a button', () => {
    expect(pageRules(over(tree('handlers')))).toEqual([handler(5, 'link', 'onload'), handler(8, 'button', 'onclick'), noLink('index.html')])
    expect(pageRules(over(tree('handlers'), TARGET, BUILT))).toEqual([handler(5, 'link', 'onload', true), handler(8, 'button', 'onclick', true)])
  })

  it('raises an inline import map to a problem and says it once, in the words fitPage has for it', () => {
    const map = problem('index.html', words.pageImportMap(5))
    expect(pageRules(over(tree('import-map')))).toEqual([map, noLink('index.html')])
    expect(words.pageImportMap(5)).toContain('write the addresses of the modules in full')
  })

  it('names an inline module, and an inline script beside a meta policy, without what the move would have done to the policy', () => {
    expect(pageRules(over(tree('inline-module')))).toEqual([inline(5, "import { run } from './sibling.js' run()"), noLink('index.html')])
    expect(pageRules(over(tree('meta-policy')))).toEqual([inline(8, 'window.hashed = true'), noLink('index.html')])
  })

  it('names the script of a page under a <base> of the site, whatever folder the base leads to', () => {
    expect(pageRules(over(tree('base-root')))).toEqual([
      problem('docs/page.html', words.pageInlineScript(8, 'window.docsPage = true', false)), problem('index.html', words.pageInlineScript(9, 'window.rootPage = true', false)), noLink('docs/page.html'), noLink('index.html')
    ])
  })
})

describe('a folder that holds integrations', () => {
  it('is told what will not run on its pages, and not the link only a site\'s page needs to be found by', () => {
    const ctx = { ...over(tree('inline-module')), manifest: { integrations: [{ id: 'a' }] } }
    expect(pageRules(ctx)).toEqual([inline(5, "import { run } from './sibling.js' run()")])
  })
})

describe('the same trees after fitTree', () => {
  it('leaves no problem but an inline import map, which cannot move into a file', () => {
    for (const name of ['vite', 'next-export', 'base-root', 'handlers', 'inline-module', 'meta-policy']) expect(pageRules(over(fitted(name))), name).toEqual([])
    expect(pageRules(over(fitted('import-map')))).toEqual([problem('index.html', words.pageImportMap(5))])
  })
})

describe('what the rule and fitPage call a script that runs', () => {
  const pages: Record<string, string> = {
    plain: page('<p>x</p>\n'),
    inline: page('<script>a()</script>\n'),
    module: page('<script type="module">import "./a.js"</script>\n'),
    data: page('<script type="application/json">{"a":1}</script>\n<script type="text/plain">x()</script>\n'),
    blank: page('<script> \n</script>\n'),
    external: page('<script src="a.js"></script>\n'),
    handler: page('<a href="#" onclick="a()">x</a>\n'),
    emptyHandler: page('<a href="#" onclick="">x</a>\n<a href="#" onmystery="a()">y</a>\n'),
    template: page('<template><script>a()</script><a onclick="a()">x</a></template>\n'),
    declared: page('<div><template shadowrootmode="open"><a onclick="a()">x</a></template></div>\n'),
    copied: page('<p><a onclick="a()">x<p>y\n'),
    comment: page('<!-- <script>a()</script> -->\n<textarea><script>a()</script></textarea>\n'),
    svg: page('<svg><script>a()</script><a onclick="a()"></a></svg>\n'),
    unclosed: '<!doctype html><link rel="orivon-manifest" href=".well-known/orivon.json"><script>a()'
  }

  it.each(Object.entries(pages))('agrees with fitPage on whether %s holds a script or a handler it moves', (_name, text) => {
    const moved = fitPage(text, 'index.html').files.length > 0
    const said = findings({ 'index.html': text }).some((one) => one.level === 'problem')
    expect(said).toBe(moved)
  })

  it('says a handler of a template a build moves as it says any, in the order the page holds them, and one of a declared shadow root as the warning of fitPage', () => {
    const body = '<template><b onclick="a()">a</b></template>\n<p onclick="b()">b</p>\n<div><template shadowrootmode="open"><i onclick="c()">c</i></template></div>\n'
    expect(findings({ 'index.html': page(body) })).toEqual([
      handler(8, 'b', 'onclick'),
      handler(9, 'p', 'onclick'),
      warning('index.html', words.pageShadowHandler(10, 'i', 'onclick'))
    ])
  })

  it('says a handler of an element the parser copies once, whether it is in the page or in a template', () => {
    expect(findings({ 'index.html': page('<p><a onclick="a()">x<p>y\n<template><p><b onclick="b()">x<p>y</template>\n') })).toEqual([handler(8, 'a', 'onclick'), handler(9, 'b', 'onclick')])
  })

  it('agrees on every committed page', () => {
    for (const name of ['vite', 'next-export', 'base-root', 'handlers', 'inline-module', 'meta-policy', 'import-map']) {
      const site = tree(name)
      for (const path of site.files().filter((one) => one.endsWith('.html'))) {
        const text = (site.read(path) as Buffer).toString('utf8')
        const inlineProblem = pageRules(over(site)).some((one) => one.level === 'problem' && one.file === path && !one.what.includes('import map'))
        expect(inlineProblem, `${name}/${path}`).toBe(fitPage(text, path).files.length > 0)
      }
    }
  })
})

describe('a script of another host', () => {
  const remote = (line: number, address: string): Finding => problem('index.html', words.pageRemoteScript(line, address))

  it('is a problem while the recorded sources admit the site\'s own files only, however the address is written', () => {
    const body = '<script src="https://cdn.example/a.js"></script>\n<script type="module" src="//cdn.example/b.js"></script>\n<script src="HTTP://CDN.example:8080/c.js" async></script>\n'
    expect(findings({ 'index.html': page(body) })).toEqual([remote(8, 'https://cdn.example/a.js'), remote(9, '//cdn.example/b.js'), remote(10, 'HTTP://CDN.example:8080/c.js')])
  })

  it('is no problem when the policy lists a host, or any scheme, since it then admits it', () => {
    const text = page('<script src="https://cdn.example/a.js"></script>\n')
    for (const sources of [[...OWN_FILES, 'https://cdn.example'], [...OWN_FILES, 'https:'], [...OWN_FILES, '*.example']]) {
      expect(findings({ 'index.html': text }, { ...TARGET, pagePolicy: { scriptSources: sources } }), sources.join(' ')).toEqual([])
    }
  })

  it('is still a problem when the policy lists only a keyword or a scheme that names no host', () => {
    const text = page('<script src="https://cdn.example/a.js"></script>\n')
    for (const sources of [[...OWN_FILES, 'blob:'], [...OWN_FILES, 'data:', "'nonce-abc'"]]) {
      expect(findings({ 'index.html': text }, { ...TARGET, pagePolicy: { scriptSources: sources } }), sources.join(' ')).toHaveLength(1)
    }
  })

  it('leaves a file of the site, in any way it is written, and a script that is no code, alone', () => {
    const body = ['./a.js', 'a.js', '/a.js', '../a.js', 'sub/a.js', '?v=1', '#x', ''].map((src) => `<script src="${src}"></script>\n`).join('') +
      '<script type="text/plain" src="https://cdn.example/a.js"></script>\n<script type="application/json" src="https://cdn.example/a.json"></script>\n'
    expect(findings({ 'index.html': page(body) })).toEqual([])
  })

  it('leaves a data: address to its own warning, which is no problem of another host: it names none', () => {
    expect(findings({ 'index.html': page('<script src="data:text/javascript,1"></script>\n') })).toEqual([warning('index.html', words.pageDataScript(8, 'src'))])
  })

  it('leaves a script of an svg, which is no <script> of the page, and a link that only preloads one', () => {
    expect(findings({ 'index.html': page('<svg><script href="https://cdn.example/a.js"></script></svg>\n', '<link rel="modulepreload" href="https://cdn.example/a.js">\n') })).toEqual([])
  })
})

describe('an Orivon that records no script policy', () => {
  const older: CompatEntry = { ...REAL }
  delete older.pagePolicy

  it('checks no page and says so once, however many pages the site has', () => {
    const files = { 'index.html': page('<script>a()</script>\n'), 'a/index.html': page('<a onclick="a()">x</a>\n'), 'b.html': '<p>' }
    expect(findings(files, older)).toEqual([hint('.', words.pagePolicyNotRecorded(nameOf(older)))])
  })

  it('says nothing of a site with no page', () => {
    expect(findings({ 'a.js': 'a()' }, older)).toEqual([])
  })

  it('records one in the newest entry of the table the command line ships', () => {
    expect(loadCompat().at(-1)?.pagePolicy?.scriptSources).toContain("'self'")
  })
})

describe('the cap of three findings of one kind on a page', () => {
  const many = (count: number, make: (index: number) => string): string => page(Array.from({ length: count }, (_, index) => make(index)).join(''))

  it('shows three inline scripts and counts the rest in one line of the same level', () => {
    expect(findings({ 'index.html': many(30, (index) => `<script>a${String(index)}()</script>\n`) })).toEqual([inline(8, 'a0()'), inline(9, 'a1()'), inline(10, 'a2()'), problem('index.html', words.pageMore(27))])
  })

  it('shows three handlers and three scripts, each kind apart, and counts the rest of each', () => {
    const body = many(5, (index) => `<script>a${String(index)}()</script><b onclick="a()"></b>\n`)
    expect(findings({ 'index.html': body })).toEqual([
      inline(8, 'a0()'), handler(8, 'b', 'onclick'), inline(9, 'a1()'), handler(9, 'b', 'onclick'), inline(10, 'a2()'), handler(10, 'b', 'onclick'),
      problem('index.html', words.pageMore(2)), problem('index.html', words.pageMore(2))
    ])
  })

  it('shows three warnings of one kind and counts the rest as warnings, and keeps the pages apart', () => {
    const anchors = many(6, () => '<a href="javascript:void(0)">x</a>\n')
    const found = findings({ 'a.html': anchors, 'b.html': anchors })
    expect(found.filter((one) => one.file === 'a.html' && one.level === 'warning')).toHaveLength(4)
    expect(found.filter((one) => one.file === 'b.html' && one.level === 'warning')).toHaveLength(4)
    expect(found.filter((one) => one.what === words.pageMore(3))).toEqual([warning('a.html', words.pageMore(3)), warning('b.html', words.pageMore(3))])
  })

  it('shows the link every page lacks for three pages and counts the pages left', () => {
    const files = Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((name) => [`${name}.html`, '<p>x</p>']))
    expect(findings(files)).toEqual([noLink('a.html'), noLink('b.html'), noLink('c.html'), hint('.', words.pagesNoManifestLinkMore(2))])
  })
})

describe('what fitPage says of a page, said as a warning and once', () => {
  it('passes on a javascript: address, speculation rules, a base outside the site, a link that leads elsewhere and a script never closed', () => {
    const head = '<base href="https://cdn.example/">\n<script type="speculationrules">{"prerender":[]}</script>\n'
    const found = findings({ 'index.html': page('<a href="javascript:go()">x</a>\n<script>never()', head).replace(LINK, '<link rel="orivon-manifest" href="/elsewhere.json">') })
    const said = fitPage(page('<a href="javascript:go()">x</a>\n<script>never()', head).replace(LINK, '<link rel="orivon-manifest" href="/elsewhere.json">'), 'index.html').findings
    expect(said.map((one) => one.level)).toEqual(['warning', 'warning', 'warning'].concat(said.length > 3 ? ['warning'] : []))
    for (const one of said) expect(found).toContainEqual(one)
  })

  it('leaves out what describes a move that check does not make, and the import map it said as a warning', () => {
    const text = page('<script>document.currentScript; a()</script>\n<b onclick="a()"></b>\n<script type="importmap">{}</script>\n', '<meta http-equiv="Content-Security-Policy" content="script-src \'sha256-AAAA\'">\n')
    const said = fitPage(text, 'index.html').findings
    expect(said.map((one) => one.level)).toContain('hint')
    const found = findings({ 'index.html': text })
    expect(found.filter((one) => one.level === 'hint')).toEqual([])
    expect(found.filter((one) => one.what.includes('import map'))).toEqual([problem('index.html', words.pageImportMap(11))])
  })

  it('says a page that is not UTF-8 in the words of fitTree, and reads its other pages', () => {
    const found = findings({ 'a.html': Buffer.from([0x3c, 0xff, 0xfe, 0x3e]), 'b.html': page('<script>a()</script>\n') })
    expect(found).toEqual([warning('a.html', words.pageNotUtf8), problem('b.html', words.pageInlineScript(8, 'a()', false))])
  })
})

describe('the page of the targets', () => {
  it('says the caps the rule holds, as the numbers it holds them to', () => {
    const text = readFileSync(join(FIXTURES, '../../../../docs/versioning.md'), 'utf8').replace(/\s+/g, ' ')
    expect([MOST_OF_A_KIND, MOST_PAGES_WITHOUT_LINK]).toEqual([3, 3])
    expect(text).toContain('three of a kind on a page are shown, then one line counts the rest')
  })
})

describe('which files are pages', () => {
  it('reads .html and .htm in any case, never a file a bundle leaves out or any other file', () => {
    const text = page('<script>a()</script>\n')
    const found = findings({ 'a.HTML': text, 'b.htm': text, 'c.js': text, '.draft/d.html': text, 'e.html.txt': text, 'sub/.hidden.html': text })
    expect(found.filter((one) => one.level === 'problem').map((one) => one.file)).toEqual(['a.HTML', 'b.htm'])
  })
})
