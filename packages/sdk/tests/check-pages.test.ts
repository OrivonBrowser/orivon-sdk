// `check` over the pages of a site: what it prints for a framework's output as written and after `fitTree`, for a folder a build
// wrote, for a page full of one thing, and for an Orivon that records no script policy. The rules are held in rules-pages.test.ts.
import { cpSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { RECORD_FILE, digestOf, recordText } from '../src/bundle/build-record.ts'
import { sourceDigest } from '../src/bundle/build-source.ts'
import { fitPage } from '../src/bundle/page.ts'
import { fitTree } from '../src/bundle/tree.ts'
import { loadCompat } from '../src/compat.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import { SDK_VERSION } from '../src/version.ts'
import * as words from '../src/words.ts'
import { run, temporary } from './bundle-support.ts'
import { FIXTURES } from './support.ts'

vi.setConfig({ testTimeout: 60_000 })

const NO_ENV = { PATH: '' }
const MANIFEST = { orivonApiVersion: 0, id: 'com.example.pages', name: 'Pages', version: '0.1.0', entry: 'index.html', capabilities: {} }

/**
 * A project whose site folder is a copy of the committed tree `name`, with a manifest beside it. With `build`, it is a project
 * a build made the site folder of and whose output folder was not kept: orivon.json and the record of that build are
 * there, so `check` reads the site folder as the one that build wrote.
 */
function projectOf (name: string, assets: string[] = [], build = false): { root: string, site: string } {
  const root = temporary()
  const site = join(root, build ? 'dist' : 'site')
  cpSync(join(FIXTURES, 'site-outputs', name), site, { recursive: true })
  mkdirSync(join(site, '.well-known'), { recursive: true })
  writeFileSync(join(site, '.well-known/orivon.json'), JSON.stringify({ ...MANIFEST, assets }))
  writeFileSync(join(root, 'orivon.json'), JSON.stringify(build ? { build: { command: 'npm run build', output: 'build' }, gate: 'off', ...MANIFEST } : { site: 'site', gate: 'off' }))
  if (build) {
    mkdirSync(join(root, '.orivon'))
    const manifest = sourceDigest(loadProject(root).project as Project)
    writeFileSync(join(root, '.orivon', RECORD_FILE), recordText({ sdk: SDK_VERSION, out: 'dist', manifest, output: digestOf(Buffer.from('')), gate: { mode: 'off' }, site: `sha256:${'0'.repeat(64)}`, written: digestOf(Buffer.from('')) }))
  }
  return { root, site }
}

const problems = (lines: readonly string[]): string[] => lines.filter((line) => line.startsWith('problem '))

describe('check over the output of a framework', () => {
  const NEXT = ['about/index.html', 'docs/guide/index.html', '_next/static/chunks/main.js']

  it('says each inline script of a Next export and the link its pages lack, and fails', async () => {
    const { root } = projectOf('next-export', NEXT)
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(code).toBe(1)
    expect(problems(out)).toHaveLength(9)
    expect(out.filter((line) => line.startsWith('problem index.html: line 1: this inline script, "self.__next_f=self.__next_f||[]", will not run in Orivon'))).toHaveLength(1)
    expect(out.filter((line) => line.startsWith('hint ') && line.includes('has no <link rel="orivon-manifest"'))).toHaveLength(3)
    expect(out.at(-2)).toMatch(/ · 9 problems, \d+ warnings$/)
  })

  it('has no problem left once fitTree has run over the folder, and no hint but the one for its addresses from the root, since it wrote the link', async () => {
    const { root, site } = projectOf('next-export', NEXT)
    expect(fitTree(site).findings).toEqual([])
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(problems(out)).toEqual([])
    expect(out.filter((line) => line.startsWith('hint '))).toEqual([`hint about/index.html: ${words.reachFromRoot('/_next/static/css/app.css', 1)}`])
    expect(code).toBe(0)
  })

  it('still fails for an inline import map after fitTree, which it cannot move into a file', async () => {
    const { root, site } = projectOf('import-map', ['main.js', 'lib.js'])
    fitTree(site)
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(problems(out)).toEqual([`problem index.html: ${words.pageImportMap(5)}`])
    expect(code).toBe(1)
  })
})

describe('check over a folder a build wrote', () => {
  it('says to run the build again, and does not ask for the link a build always writes, only that the entry page names its style sheet relatively', async () => {
    const { root } = projectOf('handlers', ['late.css'], true)
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(problems(out)).toEqual([`problem index.html: ${words.pageHandlerAttribute(5, 'link', 'onload', true)}`, `problem index.html: ${words.pageHandlerAttribute(8, 'button', 'onclick', true)}`])
    expect(out.filter((line) => line.startsWith('hint '))).toEqual([`hint index.html: ${words.reachEntryRelative('late.css', 5)}`])
    expect(code).toBe(1)
  })
})

describe('check over a page full of one thing', () => {
  it('prints three scripts and one line for the other twenty-seven', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    const scripts = Array.from({ length: 30 }, (_, index) => `<script>run${String(index)}()</script>`).join('\n')
    writeFileSync(join(site, 'index.html'), `<!doctype html>\n<link rel="orivon-manifest" href=".well-known/orivon.json">\n${scripts}\n`)
    const { out } = await run(root, NO_ENV, 'check')
    expect(problems(out)).toHaveLength(4)
    expect(problems(out).at(-1)).toBe(`problem index.html: ${words.pageMore(27)}`)
  })
})

describe('check over a page whose handlers are in a template', () => {
  /** The page `check` reads: it holds the link already, so the lines of the templates are the lines the file shows. `open` is what each template starts with. */
  const pageOf = (templates: number, open = '<template>', close = '</template>'): string =>
    `<!doctype html>\n<link rel="orivon-manifest" href=".well-known/orivon.json">\n${Array.from({ length: templates }, () => `${open}<button onclick="pick(this)">x</button>${close}`).join('\n')}\n<ul id="list"></ul>\n`
  const SHADOW: [string, string] = ['<div><template shadowrootmode="open">', '</template></div>']
  const onThePage = (out: string[]): string[] => out.filter((line) => /^(?:problem|warning|hint) index\.html/.test(line))

  it('says one a build moves as it says any handler, a problem at its own line, and says nothing of it as of a template', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), pageOf(1))
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([`problem index.html: ${words.pageHandlerAttribute(3, 'button', 'onclick', false)}`])
    expect(out.filter((line) => line.includes('<template>'))).toEqual([])
    expect(code).toBe(1)
  })

  it('says it in the words of a folder a build wrote, once the build is what moves it', async () => {
    const { root, site } = projectOf('handlers', ['late.css'], true)
    const page = readFileSync(join(site, 'index.html'), 'utf8')
    writeFileSync(join(site, 'index.html'), page.replace('</body>', '<template><i onclick="x()">y</i></template>\n</body>'))
    const { out } = await run(root, NO_ENV, 'check')
    expect(problems(out)).toEqual([
      `problem index.html: ${words.pageHandlerAttribute(5, 'link', 'onload', true)}`,
      `problem index.html: ${words.pageHandlerAttribute(8, 'button', 'onclick', true)}`,
      `problem index.html: ${words.pageHandlerAttribute(page.slice(0, page.indexOf('</body>')).split('\n').length, 'i', 'onclick', true)}`
    ])
  })

  it('says three of a kind and one line for the rest, a handler in a template counted with the others of its kind', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), pageOf(5))
    const { out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([
      ...[3, 4, 5].map((line) => `problem index.html: ${words.pageHandlerAttribute(line, 'button', 'onclick', false)}`),
      `problem index.html: ${words.pageMore(2)}`
    ])
  })

  it('lists a handler of the page and one in a template in the order the page holds them', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), '<!doctype html>\n<link rel="orivon-manifest" href=".well-known/orivon.json">\n<template><b onclick="a()">a</b></template>\n<p onclick="b()">b</p>\n<template><i onclick="c()">c</i></template>\n')
    const { out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([
      `problem index.html: ${words.pageHandlerAttribute(3, 'b', 'onclick', false)}`,
      `problem index.html: ${words.pageHandlerAttribute(4, 'p', 'onclick', false)}`,
      `problem index.html: ${words.pageHandlerAttribute(5, 'i', 'onclick', false)}`
    ])
  })

  it('says one of a template that declares a shadow root once, as a warning in its own words, and never as the problem that a handler a build moves is', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), pageOf(1, ...SHADOW))
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([`warning index.html: ${words.pageShadowHandler(3, 'button', 'onclick')}`])
    expect(problems(out)).toEqual([])
    expect(out.filter((line) => line.includes('declares a shadow root'))).toHaveLength(1)
    expect(code).toBe(0)
  })

  it('says three of a kind and one line for the rest for the handlers of a shadow root as well', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), pageOf(5, ...SHADOW))
    const { out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([
      ...[3, 4, 5].map((line) => `warning index.html: ${words.pageShadowHandler(line, 'button', 'onclick')}`),
      `warning index.html: ${words.pageMore(2)}`
    ])
  })
})

describe('check over a page whose scripts nothing moves', () => {
  /** The page `check` reads: it holds the link already, so the lines below are the lines the file shows. */
  const pageOf = (...lines: string[]): string => `<!doctype html>\n<link rel="orivon-manifest" href=".well-known/orivon.json">\n${lines.join('\n')}\n<ul id="list"></ul>\n`
  const onThePage = (out: string[]): string[] => out.filter((line) => /^(?:problem|warning|hint) index\.html/.test(line))
  /** The number the line that counts the findings gives for warnings. */
  const warningsOf = (out: string[]): number => Number(/ (\d+) warnings?$/.exec(out.at(-2) ?? '')?.[1])
  const SVG = '<svg><script>a()</script></svg>'
  const TEMPLATE = '<template><script>b()</script></template>'
  const DATA = '<script src="data:text/javascript,c()"></script>'

  it('says each of the three once, as a warning in its own words, never as the problem that an inline script of HTML is, and counts them', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), pageOf())
    const before = await run(root, NO_ENV, 'check')
    writeFileSync(join(site, 'index.html'), pageOf(SVG, TEMPLATE, DATA))
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([
      `warning index.html: ${words.pageSvgScript(3)}`,
      `warning index.html: ${words.pageTemplateScript(4, 'src')}`,
      `warning index.html: ${words.pageDataScript(5, 'src')}`
    ])
    expect(problems(out)).toEqual([])
    expect(warningsOf(out)).toBe(warningsOf(before.out) + 3)
    expect(out.at(-2)).toMatch(/ · 0 problems, \d+ warnings$/)
    expect(code).toBe(0)
  })

  it('says a frame whose page is a data: address, a frame inside a srcdoc and an <object> in a srcdoc, in the words build uses, and nothing for a sandbox that runs no script', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    const DATA_FRAME = '<iframe src="data:text/html,%3Cscript%3Ea()%3C/script%3E"></iframe>'
    const NESTED_FRAME = '<iframe srcdoc="&lt;iframe srcdoc=&quot;&amp;lt;p onclick=&amp;quot;b()&amp;quot;&amp;gt;&quot;&gt;&lt;/iframe&gt;"></iframe>'
    const SANDBOXED_FRAME = '<iframe sandbox srcdoc="&lt;script&gt;a()&lt;/script&gt;"></iframe>'
    const OBJECT_FRAME = '<iframe srcdoc="&lt;object data=&quot;pic.svg&quot;&gt;&lt;/object&gt;"></iframe>'
    writeFileSync(join(site, 'index.html'), pageOf(DATA_FRAME, NESTED_FRAME, SANDBOXED_FRAME, OBJECT_FRAME))
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([
      `warning index.html: ${words.pageFrame(3, 'data', ['script'], false)}`,
      `warning index.html: ${words.pageFrame(4, 'srcdoc', ['handler'], true)}`,
      `warning index.html: ${words.pageFrame(6, 'srcdoc', ['object'], false)}`
    ])
    expect(problems(out)).toEqual([])
    expect(code).toBe(0)
  })

  it('says three of a kind and one line for the rest, each kind counted apart from the others', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), pageOf(SVG, SVG, SVG, SVG, SVG, TEMPLATE))
    const { out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([
      ...[3, 4, 5].map((line) => `warning index.html: ${words.pageSvgScript(line)}`),
      `warning index.html: ${words.pageTemplateScript(8, 'src')}`,
      `warning index.html: ${words.pageMore(2)}`
    ])
  })
})

describe('check over a page whose frames and objects the policy refuses', () => {
  /** The page `check` reads: it holds the link already, so the lines below are the lines the file shows. */
  const pageOf = (...lines: string[]): string => `<!doctype html>\n<link rel="orivon-manifest" href=".well-known/orivon.json">\n${lines.join('\n')}\n<ul id="list"></ul>\n`
  const onThePage = (out: string[]): string[] => out.filter((line) => /^(?:problem|warning|hint) index\.html/.test(line))
  /** The number the line that counts the findings gives for warnings. */
  const warningsOf = (out: string[]): number => Number(/ (\d+) warnings?$/.exec(out.at(-2) ?? '')?.[1])
  const FRAME = '<iframe srcdoc="&lt;script&gt;a()&lt;/script&gt;"></iframe>'
  const HANDLER_FRAME = '<iframe srcdoc="&lt;p onclick=&quot;b()&quot;&gt;"></iframe>'
  const OBJECT = '<object data="pic.svg"></object>'
  const EMBED = '<embed src="pic.svg">'

  it('says each once, as a warning in its own words, never as the problem that an inline script of HTML is, and counts them', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), pageOf())
    const before = await run(root, NO_ENV, 'check')
    writeFileSync(join(site, 'index.html'), pageOf(FRAME, HANDLER_FRAME, OBJECT, EMBED))
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([
      `warning index.html: ${words.pageFrame(3, 'srcdoc', ['script'], false)}`,
      `warning index.html: ${words.pageFrame(4, 'srcdoc', ['handler'], false)}`,
      `warning index.html: ${words.pageObject(5)}`,
      `warning index.html: ${words.pageEmbed(6)}`
    ])
    expect(problems(out)).toEqual([])
    expect(warningsOf(out)).toBe(warningsOf(before.out) + 4)
    expect(out.at(-2)).toMatch(/ · 0 problems, \d+ warnings$/)
    expect(code).toBe(0)
  })

  it('says three of a kind and one line for the rest, each kind counted apart from the others', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), pageOf(OBJECT, OBJECT, OBJECT, OBJECT, OBJECT, EMBED, FRAME, FRAME, FRAME, FRAME))
    const { out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([
      ...[3, 4, 5].map((line) => `warning index.html: ${words.pageObject(line)}`),
      `warning index.html: ${words.pageEmbed(8)}`,
      ...[9, 10, 11].map((line) => `warning index.html: ${words.pageFrame(line, 'srcdoc', ['script'], false)}`),
      `warning index.html: ${words.pageMore(2)}`,
      `warning index.html: ${words.pageMore(1)}`
    ])
  })
})

describe('check against an Orivon that records no script policy', () => {
  it('says so once and reads no page', async () => {
    const older = loadCompat().find((entry) => entry.pagePolicy === undefined)
    expect(older).toBeDefined()
    const { root } = projectOf('next-export', ['about/index.html', 'docs/guide/index.html', '_next/static/chunks/main.js'])
    const { code, out } = await run(root, NO_ENV, 'check', '--target', (older?.commit ?? '').slice(0, 9))
    expect(out.filter((line) => line.includes('this inline script'))).toEqual([])
    expect(out.filter((line) => line.startsWith('hint pages') || line.includes('pages: '))).toHaveLength(1)
    expect(code).toBe(0)
  })
})

describe('check over a page that loads from other servers', () => {
  const PAGE = [
    '<!doctype html>',
    '<link rel="orivon-manifest" href=".well-known/orivon.json">',
    '<script src="https://cdn.example.com/lib.js"></script>',
    '<link rel="stylesheet" href="https://fonts.example.net/css">',
    '<link rel="modulepreload" href="https://mods.example.net/m.js">',
    ''
  ].join('\n')

  async function checked (...args: string[]): Promise<{ code: number, out: string[] }> {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), PAGE)
    return run(root, NO_ENV, 'check', ...args)
  }

  it('says the script once, as a problem, and the style sheet and the preload as the warnings they are', async () => {
    const { code, out } = await checked()
    expect(out.filter((line) => /^(?:problem|warning|hint) index\.html/.test(line))).toEqual([
      `problem index.html: ${words.pageRemoteScript(3, 'https://cdn.example.com/lib.js')}`,
      `warning index.html: ${words.reachNeverFromServer('fonts.example.net:443', 4, 'style sheet')}`,
      `warning index.html: ${words.reachNeverFromServer('mods.example.net:443', 5, 'script')}`
    ])
    expect(code).toBe(1)
  })

  it('says the script as the warning it is when the Orivon checked against records no policy', async () => {
    const older = loadCompat().find((entry) => entry.pagePolicy === undefined)
    const { code, out } = await checked('--target', (older?.commit ?? '').slice(0, 9))
    expect(out.filter((line) => /^(?:problem|warning) index\.html/.test(line))).toEqual([
      `warning index.html: ${words.reachNeverFromServer('cdn.example.com:443', 3, 'script')}`,
      `warning index.html: ${words.reachNeverFromServer('fonts.example.net:443', 4, 'style sheet')}`,
      `warning index.html: ${words.reachNeverFromServer('mods.example.net:443', 5, 'script')}`
    ])
    expect(code).toBe(0)
  })
})

describe('check over a page that loads a file the site folder does not hold', () => {
  const MISSING = /this page loads/

  it('names the page, the line, the address and the path, and ends with the code it ended with before', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    const before = await run(root, NO_ENV, 'check')
    mkdirSync(join(site, 'about'), { recursive: true })
    const text = ['<!doctype html>', '<link rel="orivon-manifest" href="../.well-known/orivon.json">', '<script type="module" src="./assets/index-Bf3k2a.js"></script>', '<link rel="stylesheet" href="./assets/index-9xQ1.css">', '']
    writeFileSync(join(site, 'about/index.html'), text.join('\n'))
    const after = await run(root, NO_ENV, 'check')
    expect(after.out.filter((line) => MISSING.test(line))).toEqual([
      `warning about/index.html: ${words.reachMissingFile(3, './assets/index-Bf3k2a.js', 'about/assets/index-Bf3k2a.js', 'script')}`,
      `warning about/index.html: ${words.reachMissingFile(4, './assets/index-9xQ1.css', 'about/assets/index-9xQ1.css', 'style sheet')}`
    ])
    expect(before.out.filter((line) => MISSING.test(line))).toEqual([])
    expect(after.code).toBe(before.code)
    expect(after.out.at(-2)).toMatch(/ · 0 problems, \d+ warnings$/)
  })

  it('finds the files a build moved the scripts of its pages into, so a built page with no wrong address gets nothing', async () => {
    const { root, site } = projectOf('next-export', ['about/index.html', 'docs/guide/index.html', '_next/static/chunks/main.js'], true)
    const fitted = fitTree(site)
    expect(fitted.findings).toEqual([])
    const { out } = await run(root, NO_ENV, 'check')
    expect(out.filter((line) => MISSING.test(line))).toEqual([])
    const moved = /<script src="([^"]+\.js)">/.exec(readFileSync(join(site, 'about/index.html'), 'utf8'))?.[1] ?? ''
    expect(moved).not.toBe('')
    expect(moved).toMatch(/^\/about\/index\.inline\.[0-9a-f]{12}\.js$/)
    rmSync(join(site, moved.slice(1)))
    const gone = await run(root, NO_ENV, 'check')
    expect(gone.out.filter((line) => MISSING.test(line))).toHaveLength(1)
    expect(gone.out.find((line) => MISSING.test(line))).toContain(moved.slice(1))
  })
})

describe('check over a page whose <body> or <html> holds an attribute from a later tag', () => {
  /** The page `check` reads: it holds the link already, so its body tag is line 7. */
  const HEAD = '<!doctype html>\n<html lang="en">\n<head>\n<title>t</title>\n<link rel="orivon-manifest" href=".well-known/orivon.json">\n</head>\n'
  const onThePage = (out: string[]): string[] => out.filter((line) => /^(?:problem|warning|hint) index\.html/.test(line))
  const said = (...late: (readonly [element: string, attribute: string])[]): string => `warning index.html: ${words.pageLateHandlers(late.map(([element, attribute]) => ({ element, attribute })))}`

  it.each([
    ['a second <body> tag', `${HEAD}<body>\n<p>x</p>\n<body onload="init()">\n</body>\n</html>\n`, [['body', 'onload']]],
    ['a <body> tag behind content', `${HEAD}<p>x</p>\n<body onload="init()">\n</body>\n</html>\n`, [['body', 'onload']]],
    ['a second <html> tag', `${HEAD}<body>\n<p>x</p>\n<html onclick="init()">\n</body>\n</html>\n`, [['html', 'onclick']]]
  ] as const)('says the one warning build gives for %s, and no problem for the attribute', async (_name, page, late) => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), page)
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([said(...late)])
    expect(problems(out)).toEqual([])
    expect(code).toBe(0)
  })

  it('says it in a folder a build wrote as that warning, and never asks for a build the attribute would not be moved by', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'], true)
    writeFileSync(join(site, 'index.html'), `${HEAD}<body>\n<p>x</p>\n<body onload="init()">\n</body>\n</html>\n`)
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out).filter((line) => !line.startsWith('hint '))).toEqual([said(['body', 'onload'])])
    expect(out.filter((line) => line.includes('run orivon-sdk build again'))).toEqual([])
    expect(code).toBe(0)
  })

  it('says the attribute of the first <body> tag as the handler it is and the one of a later tag as the warning', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), `${HEAD}<body onclick="a()">\n<p>x</p>\n<body onresize="b()">\n</body>\n</html>\n`)
    const { out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([`problem index.html: ${words.pageHandlerAttribute(7, 'body', 'onclick', false)}`, said(['body', 'onresize'])])
  })
})

describe('check over a page that writes an on...= attribute more than once for an element', () => {
  /** The page `check` reads: it holds the link already, so its body tag is line 7. */
  const HEAD = '<!doctype html>\n<html lang="en">\n<head>\n<title>t</title>\n<link rel="orivon-manifest" href=".well-known/orivon.json">\n</head>\n'
  const onThePage = (out: string[]): string[] => out.filter((line) => /^(?:problem|warning) index\.html/.test(line))
  const said = (element: string, attribute: string, line: number): string => `warning index.html: ${words.pageRepeatedHandlers([{ element, attribute, line }])}`
  const BODY_TWICE = `${HEAD}<body onload="init()">\n<p>x</p>\n<body onload="again()">\n</body>\n</html>\n`
  const BUTTON_TWICE = `${HEAD}<body>\n<button onclick="a()" onclick="b()" onfocus="f()">x</button>\n</body>\n</html>\n`
  const HTML_TWICE = `${HEAD.replace('<html lang="en">', '<html lang="en" onclick="a()">')}<body>\n<p>x</p>\n<html onclick="b()">\n</body>\n</html>\n`
  /** [name, the page, what a folder with no build says of it, what a built folder says]: the attribute that is not repeated is a handler a build moves, so it is a problem until a build has. */
  const CASES = [
    ['a second <body> tag', BODY_TWICE, [said('body', 'onload', 7)], [said('body', 'onload', 7)]],
    ['one tag', BUTTON_TWICE, [`problem index.html: ${words.pageHandlerAttribute(8, 'button', 'onfocus', false)}`, said('button', 'onclick', 8)], [said('button', 'onclick', 9)]],
    ['a second <html> tag', HTML_TWICE, [said('html', 'onclick', 2)], [said('html', 'onclick', 2)]]
  ] as const

  it.each(CASES)('says the one warning build gives for %s in a folder with no build, and no problem for the attribute it keeps', async (_name, page, expected) => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), page)
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual(expected)
    expect(out.filter((line) => line.includes('is written more than once'))).toHaveLength(1)
    expect(code).toBe(expected.some((line) => line.startsWith('problem ')) ? 1 : 0)
  })

  it.each(CASES)('says the same warning for %s in a folder a build wrote, and asks for no build', async (_name, page, _before, expected) => {
    const { root, site } = projectOf('vite', ['favicon.svg'], true)
    writeFileSync(join(site, 'index.html'), page)
    fitTree(site)
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual(expected)
    expect(problems(out)).toEqual([])
    expect(out.filter((line) => line.includes('run orivon-sdk build again'))).toEqual([])
    expect(code).toBe(0)
  })

  it('agrees with build on the page: the warning check says is the one fitPage gives', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), BUTTON_TWICE)
    const { out } = await run(root, NO_ENV, 'check')
    expect(out.filter((line) => line.startsWith('warning index.html: ')).map((line) => line.slice('warning index.html: '.length))).toEqual(fitPage(BUTTON_TWICE, 'index.html').findings.filter((finding) => finding.level === 'warning').map((finding) => finding.what))
  })
})

describe('check over a page that holds a script with an attribute written more than once on its tag', () => {
  /** The page `check` reads: it holds the link already, so its body tag is line 7 and the line after it is 8. */
  const HEAD = '<!doctype html>\n<html lang="en">\n<head>\n<title>t</title>\n<link rel="orivon-manifest" href=".well-known/orivon.json">\n</head>\n'
  const onThePage = (out: string[]): string[] => out.filter((line) => /^(?:problem|warning) index\.html/.test(line))
  const said = (line: number, ...attributes: string[]): string => `warning index.html: ${words.pageRepeatedScriptAttributes(line, attributes)}`
  const SCRIPT_TWICE = `${HEAD}<body>\n<script defer defer>go()</script>\n</body>\n</html>\n`
  const OUTSIDE = '<base href="https://elsewhere.example/">'
  const outside = (page: string): string => page.replace('</head>', `${OUTSIDE}\n</head>`)
  const baseSaid = `warning index.html: ${words.pageBaseOutside(6, 'https://elsewhere.example/')}`

  it.each([
    ['defer twice', SCRIPT_TWICE, said(8, 'defer')],
    ['integrity twice on a module script', SCRIPT_TWICE.replace('<script defer defer>', '<script type="module" integrity="a" integrity="b">'), said(8, 'integrity')],
    ['nonce and async twice', SCRIPT_TWICE.replace('<script defer defer>', '<script nonce="a" async nonce="b" async>'), said(8, 'nonce', 'async')]
  ])('says the warning build gives for %s, in a folder with no build, and no problem for the script', async (_name, page, expected) => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), page)
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([expected])
    expect(out.filter((line) => line.includes('written more than once on its tag'))).toHaveLength(1)
    expect(code).toBe(0)
  })

  it('says the same warning in a folder a build wrote, whose script the build left, and asks for no build', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'], true)
    writeFileSync(join(site, 'index.html'), SCRIPT_TWICE)
    fitTree(site)
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([said(8, 'defer')])
    expect(problems(out)).toEqual([])
    expect(out.filter((line) => line.includes('run orivon-sdk build again'))).toEqual([])
    expect(code).toBe(0)
  })

  it('agrees with build on the page: the warning check says is the one fitPage gives', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), SCRIPT_TWICE)
    const { out } = await run(root, NO_ENV, 'check')
    expect(out.filter((line) => line.startsWith('warning index.html: ')).map((line) => line.slice('warning index.html: '.length))).toEqual(fitPage(SCRIPT_TWICE, 'index.html').findings.filter((finding) => finding.level === 'warning').map((finding) => finding.what))
  })

  it('says the problem of an inline script for a script that is not repeated, and for the one that is on a page build cannot fit', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), `${HEAD}<body>\n<script defer>once()</script>\n</body>\n</html>\n`)
    const once = await run(root, NO_ENV, 'check')
    expect(onThePage(once.out)).toEqual([`problem index.html: ${words.pageInlineScript(8, 'once()', false)}`])
    writeFileSync(join(site, 'index.html'), outside(SCRIPT_TWICE))
    const left = await run(root, NO_ENV, 'check')
    expect(onThePage(left.out)).toEqual([`problem index.html: ${words.pageInlineScript(9, 'go()', false)}`, baseSaid])
    expect(left.out.filter((line) => line.includes('written more than once'))).toEqual([])
    expect(left.code).toBe(1)
  })
})

describe('check over a page build cannot fit, which holds an on...= attribute written more than once or on a later tag', () => {
  const HEAD = '<!doctype html>\n<html lang="en">\n<head>\n<title>t</title>\n<link rel="orivon-manifest" href=".well-known/orivon.json">\n<base href="https://elsewhere.example/">\n</head>\n'
  const onThePage = (out: string[]): string[] => out.filter((line) => /^(?:problem|warning) index\.html/.test(line))
  const handler = (line: number, element: string, attribute: string): string => `problem index.html: ${words.pageHandlerAttribute(line, element, attribute, false)}`
  const baseSaid = `warning index.html: ${words.pageBaseOutside(6, 'https://elsewhere.example/')}`

  it('says a problem for the attribute written twice on one tag, as for every handler of the page, which no build moves', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), `${HEAD}<body>\n<button onclick="A()" onclick="B()">a</button>\n<button onclick="C()">c</button>\n</body>\n</html>\n`)
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([handler(9, 'button', 'onclick'), handler(10, 'button', 'onclick'), baseSaid])
    expect(out.filter((line) => line.includes('is written more than once'))).toEqual([])
    expect(code).toBe(1)
  })

  it('says a problem for the attribute a later <body> tag gave, and for the one the first tag holds', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), `${HEAD}<body onload="a()">\n<p>x</p>\n<body onload="b()" onresize="c()">\n</body>\n</html>\n`)
    const { code, out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([handler(8, 'body', 'onload'), handler(8, 'body', 'onresize'), baseSaid])
    expect(out.filter((line) => line.includes('written on a later tag'))).toEqual([])
    expect(code).toBe(1)
  })

  it('says a problem for the one inside a <template> a script copies', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), `${HEAD}<body>\n<template><i onclick="A()" onclick="B()">t</i></template>\n</body>\n</html>\n`)
    const { out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([handler(9, 'i', 'onclick'), baseSaid])
  })

  it('says the warning and no problem for the same page when its <base> stays in the site, as ever', async () => {
    const { root, site } = projectOf('vite', ['favicon.svg'])
    writeFileSync(join(site, 'index.html'), `${HEAD.replace('https://elsewhere.example/', './')}<body>\n<button onclick="A()" onclick="B()">a</button>\n<button onclick="C()">c</button>\n</body>\n</html>\n`)
    const { out } = await run(root, NO_ENV, 'check')
    expect(onThePage(out)).toEqual([`problem index.html: ${words.pageHandlerAttribute(10, 'button', 'onclick', false)}`, `warning index.html: ${words.pageRepeatedHandlers([{ element: 'button', attribute: 'onclick', line: 9 }])}`])
  })
})
