// fitTree: every page of a site folder, on small committed trees shaped like what framework builds write.
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { markerOf } from '../src/bundle/page-handlers.ts'
import { runText } from '../src/bundle/page-run.ts'
import { fitTree } from '../src/bundle/tree.ts'
import { hint, problem, warning } from '../src/findings.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'
import { FIXTURES } from './support.ts'

const digest = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 12)
/** The name a file of moved scripts gets: `inline` and twelve hex digits of its text. */
const named = (text: string): string => `inline.${digest(text)}.js`

/** A new folder holding a copy of the committed tree `name`. */
function copyOf (name: string): string {
  const root = temporary()
  cpSync(join(FIXTURES, 'site-outputs', name), root, { recursive: true })
  return root
}

/** Every file under `root` by its path from there. */
function snapshot (root: string, folder = ''): Record<string, string> {
  const found: Record<string, string> = {}
  for (const entry of readdirSync(join(root, folder)).sort()) {
    const path = folder === '' ? entry : `${folder}/${entry}`
    if (statSync(join(root, path)).isDirectory()) Object.assign(found, snapshot(root, path))
    else found[path] = readFileSync(join(root, path), 'utf8')
  }
  return found
}

const read = (root: string, path: string): string => readFileSync(join(root, path), 'utf8')
const scriptTags = (page: string): string[] => [...page.matchAll(/<script[^>]*>/g)].map((match) => match[0])

describe('a build that already fits', () => {
  it('gets the manifest link in its one page and nothing else', () => {
    const root = copyOf('vite')
    const before = snapshot(root)
    const fitted = fitTree(root)
    expect(fitted).toEqual({ findings: [], pages: ['index.html'], files: [], attributeFiles: 0 })
    const after = snapshot(root)
    expect(Object.keys(after)).toEqual(Object.keys(before))
    expect(after['index.html']).toBe((before['index.html'] ?? '').replace('  </head>', '    <link rel="orivon-manifest" href=".well-known/orivon.json">\n  </head>'))
    for (const path of Object.keys(before).filter((one) => one !== 'index.html')) expect(after[path]).toBe(before[path])
  })

  it('writes nothing the second time and the same bytes the first time on another copy', () => {
    const root = copyOf('vite')
    fitTree(root)
    const once = snapshot(root)
    expect(fitTree(root)).toEqual({ findings: [], pages: [], files: [], attributeFiles: 0 })
    expect(snapshot(root)).toEqual(once)
    const other = copyOf('vite')
    fitTree(other)
    expect(snapshot(other)).toEqual(once)
  })
})

describe('nested pages with inline scripts, as a Next export writes them', () => {
  const pages = ['about/index.html', 'docs/guide/index.html', 'index.html']
  // The export names its own scripts from the root (`/_next/...`), so a page in any folder is given the link, and the files that hold its moved scripts, from the root too.
  const hrefs: Record<string, string> = { 'index.html': '/.well-known/orivon.json', 'about/index.html': '/.well-known/orivon.json', 'docs/guide/index.html': '/.well-known/orivon.json' }
  /** The first two scripts of a page run one after another, which is one file; the third stands behind a block of data, which is a file of its own. */
  const start = ['self.__next_f=self.__next_f||[]', 'self.__next_f.push([1,"0:[\\"$\\",\\"main\\",null,{}]\\n"])']
  const last = 'self.__next_f.push([1,"done"])'
  const made = [runText(start), last]

  it('moves its scripts into files of its page folder, those that run in order into one, in the places they were, and leaves the JSON block', () => {
    const root = copyOf('next-export')
    const before = snapshot(root)
    const fitted = fitTree(root)
    expect(fitted.findings).toEqual([])
    expect(fitted.pages).toEqual(pages)
    const folderOf = (page: string): string => page.slice(0, page.length - 'index.html'.length)
    expect(fitted.files).toEqual(pages.flatMap((page) => made.map((text) => `${folderOf(page)}${named(text)}`)))
    for (const page of pages) {
      const text = read(root, page)
      const original = before[page] ?? ''
      expect(scriptTags(text)).toEqual([
        '<script src="/_next/static/chunks/webpack.js" async="">',
        '<script src="/_next/static/chunks/main.js" async="">',
        `<script src="/${folderOf(page)}${named(made[0] ?? '')}">`,
        '<script src="/_next/static/chunks/page.js" defer="">',
        '<script id="__NEXT_DATA__" type="application/json">',
        `<script src="/${folderOf(page)}${named(last)}">`
      ])
      expect(text).toContain('<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{}},"page":"/"}</script>')
      expect(text).toContain(`<link rel="orivon-manifest" href="${hrefs[page] ?? ''}"></head>`)
      const expected = original.replace('</head>', `<link rel="orivon-manifest" href="${hrefs[page] ?? ''}"></head>`)
        .replace(`<script>${start[0] ?? ''}</script>`, `<script src="/${folderOf(page)}${named(made[0] ?? '')}"></script>`)
        .replace(`<script>${start[1] ?? ''}</script>`, '')
        .replace(`<script>${last}</script>`, `<script src="/${folderOf(page)}${named(last)}"></script>`)
      expect(text).toBe(expected)
      for (const [index, script] of made.entries()) expect(read(root, `${folderOf(page)}${named(script)}`), `${page} ${String(index)}`).toBe(script)
    }
    expect(readFileSync(join(root, '_next/static/chunks/main.js'), 'utf8')).toBe(before['_next/static/chunks/main.js'])
  })

  it('is the same on a second run and on another copy', () => {
    const root = copyOf('next-export')
    fitTree(root)
    const once = snapshot(root)
    expect(fitTree(root)).toEqual({ findings: [], pages: [], files: [], attributeFiles: 0 })
    expect(snapshot(root)).toEqual(once)
    const other = copyOf('next-export')
    expect(fitTree(other).files).toHaveLength(6)
    expect(snapshot(other)).toEqual(once)
  })

  it('writes one file for the pages of a folder that hold the same scripts, as a Next export writes its 404 beside its other pages', () => {
    const root = copyOf('next-export')
    writeFileSync(join(root, '404.html'), read(root, 'index.html'))
    writeFileSync(join(root, 'about.html'), read(root, 'index.html'))
    const fitted = fitTree(root)
    expect(fitted.pages).toEqual(['404.html', 'about.html', 'about/index.html', 'docs/guide/index.html', 'index.html'])
    expect(fitted.files.filter((path) => !path.includes('/'))).toEqual(made.map((text) => named(text)))
    for (const page of ['404.html', 'about.html', 'index.html']) expect(read(root, page)).toContain(`<script src="/${named(made[0] ?? '')}"></script>`)
  })
})

describe('a <base href="/">', () => {
  it('puts the files of a page in the folder the base resolves to, whatever folder the page is in', () => {
    const root = copyOf('base-root')
    const fitted = fitTree(root)
    expect(fitted.findings).toEqual([])
    expect(fitted.pages).toEqual(['docs/page.html', 'index.html'])
    expect(fitted.files).toEqual([named('window.docsPage = true'), named('window.rootPage = true')])
    expect(read(root, named('window.docsPage = true'))).toBe('window.docsPage = true')
    expect(read(root, 'docs/page.html')).toContain(`<script src="/${named('window.docsPage = true')}"></script>`)
    expect(read(root, 'docs/page.html')).toContain('<title>Docs page</title>\n<link rel="orivon-manifest" href="/.well-known/orivon.json">\n</head>')
    expect(existsSync(join(root, 'docs', named('window.docsPage = true')))).toBe(false)
  })
})

describe('an inline module that imports a sibling', () => {
  it('becomes a file beside the sibling, so its relative import reads what it read inline', () => {
    const root = copyOf('inline-module')
    const text = "\nimport { run } from './sibling.js'\nrun()\n"
    const fitted = fitTree(root)
    expect(fitted.files).toEqual([named(text)])
    expect(read(root, named(text))).toBe(text)
    expect(read(root, 'index.html')).toContain(`<script type="module" src="./${named(text)}"></script>`)
    expect(existsSync(join(root, 'sibling.js'))).toBe(true)
  })
})

describe('what a page carries that needs more than a move', () => {
  it('turns an on... attribute into a file that sets the handler of its element, and says what is not kept', () => {
    const root = copyOf('handlers')
    const fitted = fitTree(root)
    const [early] = fitted.files
    expect(fitted.files).toHaveLength(1)
    expect(fitted.attributeFiles).toBe(1)
    expect(early).toMatch(/^index\.early\.[0-9a-f]{12}\.js$/)
    expect(fitted.findings).toEqual([hint('index.html', words.pageEarlyMoved(2, early ?? ''))])
    const page = read(root, 'index.html')
    expect(page).toContain(`<script src="./${early ?? ''}"></script>\n<link rel="stylesheet" href="late.css" media="print" onorivon="${markerOf([{ event: 'load', window: false, code: "this.media='all'" }])}">`)
    expect(page).toContain(`<button id="go" onorivon="${markerOf([{ event: 'click', window: false, code: 'count(); return false' }])}">Go</button>`)
    expect(page).not.toContain('orivon-body-read')
    expect(read(root, early ?? '')).toContain("this.media='all'")
    expect(read(root, early ?? '')).toContain('count()')
  })

  it("adds 'self' to a meta policy that would refuse the files, and says so", () => {
    const root = copyOf('meta-policy')
    const fitted = fitTree(root)
    expect(fitted.findings).toEqual([hint('index.html', words.pageMetaPolicyPatched(4))])
    expect(read(root, 'index.html')).toContain(`content="script-src 'self' 'sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='; object-src 'none'"`)
  })

  it('says an inline import map will not run, and changes only what it can', () => {
    const root = copyOf('import-map')
    const before = snapshot(root)
    const fitted = fitTree(root)
    expect(fitted).toEqual({ findings: [warning('index.html', words.pageImportMap(5))], pages: ['index.html'], files: [], attributeFiles: 0 })
    expect(read(root, 'index.html')).toBe((before['index.html'] ?? '').replace('</head>', '<link rel="orivon-manifest" href=".well-known/orivon.json">\n</head>'))
  })

  it('passes the places for the visitor page to every page', () => {
    const root = copyOf('next-export')
    fitTree(root, { aheadOfCode: '<!--AHEAD-->', firstInBody: '<!--BODY-->' })
    for (const page of ['index.html', 'about/index.html', 'docs/guide/index.html']) {
      expect(read(root, page)).toContain('<!--AHEAD--><link rel="stylesheet" href="/_next/static/css/app.css"')
      expect(read(root, page)).toContain('<body><!--BODY--><main>')
    }
  })
})

describe('which files are pages', () => {
  it('takes .html and .htm in any case, and leaves every other file and folder the walk leaves out alone', () => {
    const root = temporary()
    mkdirSync(join(root, '.hidden'))
    for (const [path, text] of Object.entries({ 'a.htm': '<script>a()</script>', 'B.HTML': '<script>b()</script>', 'c.html.txt': '<script>c()</script>', 'd.js': '<script>d()</script>', '.hidden/e.html': '<script>e()</script>' })) writeFileSync(join(root, path), text)
    const fitted = fitTree(root)
    expect(fitted.pages).toEqual(['B.HTML', 'a.htm'])
    expect(read(root, 'c.html.txt')).toBe('<script>c()</script>')
    expect(read(root, '.hidden/e.html')).toBe('<script>e()</script>')
    expect(fitted.files).toEqual([named('b()'), named('a()')])
  })

  it('leaves a page that is not UTF-8 as it was written and says so', () => {
    const root = copyOf('vite')
    const bytes = Buffer.concat([Buffer.from('<head></head><p>caf'), Buffer.from([0xe9]), Buffer.from('</p><script>a()</script>')])
    writeFileSync(join(root, 'latin.html'), bytes)
    const fitted = fitTree(root)
    expect(fitted.pages).toEqual(['index.html'])
    expect(fitted.findings).toEqual([warning('latin.html', words.pageNotUtf8)])
    expect(readFileSync(join(root, 'latin.html')).equals(bytes)).toBe(true)
  })
})

describe('a name that a file with other content holds', () => {
  const taken = named('self.__next_f.push([1,"done"])')

  it('is a problem and nothing is written or overwritten, whatever else the site holds', () => {
    const root = copyOf('next-export')
    writeFileSync(join(root, taken), 'other content')
    const before = snapshot(root)
    const fitted = fitTree(root)
    expect(fitted).toEqual({ findings: [problem(taken, words.pageFileTaken)], pages: [], files: [], attributeFiles: 0 })
    expect(snapshot(root)).toEqual(before)
  })

  it('is a problem too when the name is a folder', () => {
    const root = copyOf('next-export')
    mkdirSync(join(root, 'about', taken), { recursive: true })
    const before = Object.keys(snapshot(root))
    expect(fitTree(root).findings).toEqual([problem(`about/${taken}`, words.pageFileTaken)])
    expect(Object.keys(snapshot(root))).toEqual(before)
  })

  it('is no problem when the file holds the very content, and that file is not counted as written', () => {
    const root = copyOf('next-export')
    writeFileSync(join(root, taken), 'self.__next_f.push([1,"done"])')
    const fitted = fitTree(root)
    expect(fitted.findings).toEqual([])
    expect(fitted.files).toHaveLength(5)
    expect(fitted.pages).toHaveLength(3)
  })
})

describe('a folder the walk refuses', () => {
  it('is reported as the walk reports it and nothing is written', () => {
    const root = copyOf('vite')
    mkdirSync(join(root, 'node_modules'))
    const before = snapshot(root)
    expect(fitTree(root)).toEqual({ findings: [problem('node_modules', words.walkFolder('node_modules'))], pages: [], files: [], attributeFiles: 0 })
    expect(snapshot(root)).toEqual(before)
  })

  it.skipIf(process.platform === 'win32')('is a symbolic link too', () => {
    const root = copyOf('vite')
    symlinkSync(join(root, 'index.html'), join(root, 'again.html'))
    const before = read(root, 'index.html')
    expect(fitTree(root).findings).toEqual([problem('again.html', words.walkSymlink)])
    expect(read(root, 'index.html')).toBe(before)
  })
})

describe('text placed in every page, and a second pass over the result', () => {
  const up = (folder: string): string => '../'.repeat(folder.split('/').length - 1)
  const PLACE = { aheadOfCode: (folder: string) => `<script src="${up(folder)}orivon-gate/gate.js"></script>`, placedScript: 'orivon-gate/gate.js' }

  it('gives each page the text made for its own folder', () => {
    const root = copyOf('next-export')
    fitTree(root, PLACE)
    expect(read(root, 'index.html')).toContain('<script src="orivon-gate/gate.js"></script><link rel="stylesheet"')
    expect(read(root, 'about/index.html')).toContain('<script src="../orivon-gate/gate.js"></script><link rel="stylesheet"')
    expect(read(root, 'docs/guide/index.html')).toContain('<script src="../../orivon-gate/gate.js"></script><link rel="stylesheet"')
  })

  it('refuses a tree whose pages hold the text already, names each page, and writes nothing, so a second pass never doubles the tags', () => {
    const root = copyOf('next-export')
    expect(fitTree(root, PLACE).findings.filter((found) => found.level === 'problem')).toEqual([])
    const placed = snapshot(root)
    const again = fitTree(root, PLACE)
    expect(again).toEqual({
      findings: [problem('about/index.html', words.pageVisitorTwice(1, 'orivon-gate/gate.js')), problem('docs/guide/index.html', words.pageVisitorTwice(1, 'orivon-gate/gate.js')), problem('index.html', words.pageVisitorTwice(1, 'orivon-gate/gate.js'))],
      pages: [],
      files: [],
      attributeFiles: 0
    })
    expect(snapshot(root)).toEqual(placed)
    expect((read(root, 'index.html').match(/orivon-gate\/gate\.js/g) ?? []).length).toBe(1)
  })

  it('still writes nothing the second time when there is no text to place', () => {
    const root = copyOf('next-export')
    fitTree(root)
    const fitted = snapshot(root)
    expect(fitTree(root)).toEqual({ findings: [], pages: [], files: [], attributeFiles: 0 })
    expect(snapshot(root)).toEqual(fitted)
  })
})
