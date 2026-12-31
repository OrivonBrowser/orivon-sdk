// `orivon-sdk build` places the visitor page on every page of the site: its seven files, the two tags ahead of the code and the text for a visitor with
// no JavaScript first in <body>, and nothing else of a page changes. The committed project has a page at the root, one in a folder two deep and one
// under <base href="/">.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { readPage } from '../src/bundle/page-read.ts'
import { runText } from '../src/bundle/page-run.ts'
import { VISITOR_FILES, visitorBytes } from '../src/bundle/visitor.ts'
import * as words from '../src/words.ts'
import { loadPage } from '../../site/tests/gate-dom.ts'
import { run } from './bundle-support.ts'
import { BUILT, ENV, built, handBuilt, pagesBuilt, pagesCopy, projectText, snapshotOf, treeOf } from './build-support.ts'

vi.setConfig({ testTimeout: 300_000 })

/** What the project of three pages makes with the visitor page: the bundle hash moves when a file of `orivon-site`'s gate/ does, or the form or the place of what `build` writes into a page (its tags, its link to the manifest, the files that hold a moved script) does, on purpose. */
const PAGES_BUNDLE_LINE = 'Bundle sha256:6b58d9feaa77f487c08519edacbd4a0bd521bf66501eae1eafc61babad930d0a · 17 files · 102844 bytes'
/** The committed project with one page, with the gate off, as it was before the visitor page: its hash must not move. */
const BEFORE_LINE = 'Bundle sha256:98d1f84d877d214c1cc83edbf93045a0f128023b4ea2b18136e7e7e82a96711a · 5 files · 649 bytes'
const VISITOR_LINE = 'Visitor page on 3 pages (mode page): a browser that is not Orivon is told what this site needs'
const NOSCRIPT = visitorBytes('noscript.html').toString('utf8').trim()
const PAGE_PATHS = ['index.html', 'docs/guide/index.html', 'docs/page.html']

const tags = (up: string, attributes = ''): string => `<script src="${up}orivon-gate/core.js"></script><script src="${up}orivon-gate/gate.js"${attributes}></script>`
const link = (up: string): string => `<link rel="orivon-manifest" href="${up}.well-known/orivon.json">`
const readPageOf = (root: string, path: string): string => readFileSync(join(root, 'dist', path), 'utf8')

/** The page `build` wrote with no visitor page, from the same project. */
async function withoutGate (): Promise<string> {
  return (await pagesBuilt('off')).root
}

describe('build, with the visitor page on every page', () => {
  it('copies the seven files of the package into orivon-gate/ of the site folder, byte for byte', async () => {
    const { root, code } = await pagesBuilt()
    expect(code).toBe(0)
    for (const name of VISITOR_FILES) expect(readFileSync(join(root, 'dist/orivon-gate', name)).equals(visitorBytes(name)), name).toBe(true)
    expect(treeOf(join(root, 'dist', 'orivon-gate'))).toEqual([...VISITOR_FILES].sort())
  })

  it('puts the two tags once in each page, ahead of its first script and stylesheet and after its title and the link to the manifest, with the ../ the page needs and from the root under a <base> at the root', async () => {
    const { root } = await pagesBuilt()
    const index = readPageOf(root, 'index.html')
    expect(index).toContain(`  <title>Pages</title>\n  ${link('')}\n  ${tags('')}\n  <link rel="stylesheet" href="./assets/app.css">\n`)
    expect(readPageOf(root, 'docs/guide/index.html')).toContain(`  <title>Guide</title>\n  ${link('../../')}\n  ${tags('../../')}\n  <link rel="stylesheet" href="../../assets/app.css">\n`)
    expect(readPageOf(root, 'docs/page.html')).toContain(`<base href="/">\n<title>Docs page</title>\n${link('/')}\n${tags('/')}\n<script src="/inline.`)
    for (const path of PAGE_PATHS) expect((readPageOf(root, path).match(/orivon-gate\/gate\.js/g) ?? []).length, path).toBe(1)
  })

  it('puts the text for a visitor with no JavaScript first in <body>, as the package holds it but for the newline it ends with', async () => {
    const { root } = await pagesBuilt()
    for (const path of PAGE_PATHS) expect(readPageOf(root, path), path).toContain(`<body>${NOSCRIPT}`)
  })

  it('changes no other byte of a page: each page is the one built with the gate off, with the tags and the text put in and the link to the manifest ahead of the tags', async () => {
    const off = await withoutGate()
    const { root } = await pagesBuilt()
    const placed = (path: string, before: string, up: string, indent: string): string => readPageOf(off, path).replace(`${indent}${link(up)}\n</head>`, '</head>').replace(`${indent}${before}`, `${indent}${link(up)}\n${indent}${tags(up)}\n${indent}${before}`).replace('<body>', `<body>${NOSCRIPT}`)
    expect(readPageOf(root, 'index.html')).toBe(placed('index.html', '<link rel="stylesheet"', '', '  '))
    expect(readPageOf(root, 'docs/guide/index.html')).toBe(placed('docs/guide/index.html', '<link rel="stylesheet"', '../../', '  '))
    expect(readPageOf(root, 'docs/page.html')).toBe(placed('docs/page.html', '<script src="/inline.', '/', ''))
    expect(snapshotOf(join(root, 'dist/assets'))).toEqual(snapshotOf(join(off, 'dist/assets')))
  })

  it('writes every address of the tags to a file the site holds, from the folder each page resolves against', async () => {
    const { root } = await pagesBuilt()
    for (const path of PAGE_PATHS) {
      const page = readPage(readPageOf(root, path))
      const base = page.elements.find((element) => element.name === 'base')?.attrs.get('href')
      const against = new URL(base ?? '', `https://site.invalid/${path}`)
      const sources = page.elements.filter((element) => element.name === 'script' && element.attrs.has('src')).map((element) => new URL(element.attrs.get('src') as string, against).pathname.slice(1))
      expect(sources.slice(0, 2), path).toEqual(['orivon-gate/core.js', 'orivon-gate/gate.js'])
      for (const source of sources) expect(existsSync(join(root, 'dist', source)), `${path}: ${source}`).toBe(true)
    }
  })

  it('puts the tags before the scripts that moved, which keep their order', async () => {
    const { root } = await pagesBuilt()
    const guide = readPageOf(root, 'docs/guide/index.html')
    const sources = [...guide.matchAll(/<script src="([^"]+)"/g)].map((match) => match[1] as string)
    expect(sources.slice(0, 2)).toEqual(['../../orivon-gate/core.js', '../../orivon-gate/gate.js'])
    expect(sources.slice(2).map((source) => readFileSync(join(root, 'dist/docs/guide', source), 'utf8'))).toEqual([runText(['window.guide = 1', 'window.guide += 1'])])
    const index = readPageOf(root, 'index.html')
    const ordered = [...index.matchAll(/<script src="([^"]+)"/g)].map((match) => match[1] as string)
    expect(ordered.slice(0, 2)).toEqual(['orivon-gate/core.js', 'orivon-gate/gate.js'])
    expect(ordered.slice(2).map((source) => readFileSync(join(root, 'dist', source), 'utf8'))).toEqual(['document.title += " (home)"', 'document.getElementById("app").textContent = "home"'])
  })

  it('prints the line about the pages and then the line about the visitor page, before the bundle line', async () => {
    const { out } = await pagesBuilt()
    expect(out).toEqual([
      words.buildRunning('node make-site.mjs'),
      words.buildCopied('build', 'dist', 5),
      words.buildPrepared(3, 4, 0),
      VISITOR_LINE,
      PAGES_BUNDLE_LINE
    ])
    expect(VISITOR_LINE).toBe(words.buildVisitor(3, 'page'))
  })

  it('leaves a tree that hash --check, check and pack accept, with the bundle hash it printed, and the same one when it builds again', async () => {
    const { root, out } = await pagesBuilt()
    expect(await run(root, ENV, 'hash', '--check')).toMatchObject({ code: 0, out: [out.at(-1)] })
    expect((await run(root, ENV, 'check')).code).toBe(0)
    expect((await run(root, ENV, 'pack')).code).toBe(0)
    const first = snapshotOf(join(root, 'dist'))
    const again = await run(root, ENV, 'build')
    expect(again.out).toEqual(out)
    expect(snapshotOf(join(root, 'dist'))).toEqual(first)
  })

  it('declares the seven files in the manifest of the site, as it does every file of it', async () => {
    const { root } = await pagesBuilt()
    const manifest = JSON.parse(readFileSync(join(root, 'dist/.well-known/orivon.json'), 'utf8')) as { assets: string[] }
    for (const name of VISITOR_FILES) expect(manifest.assets).toContain(`orivon-gate/${name}`)
  })
})

describe('build, with the gate as the project file writes it', () => {
  it('writes no folder, no tag and no line with the gate off, and the bundle hash the project had before the visitor page existed', async () => {
    const { root, out } = await pagesBuilt('off')
    expect(existsSync(join(root, 'dist/orivon-gate'))).toBe(false)
    for (const path of PAGE_PATHS) expect(readPageOf(root, path), path).not.toMatch(/orivon-gate|<noscript/)
    expect(out.some((line) => line.startsWith('Visitor page'))).toBe(false)
    const one = await built()
    expect(one.out.at(-1)).toBe(BEFORE_LINE)
  })

  it('takes the gate as a bare word for the mode: card is written as data-mode="card", and the line says which mode', async () => {
    const { root, out } = await pagesBuilt('card')
    expect(readPageOf(root, 'index.html')).toContain(tags('', ' data-mode="card"'))
    expect(out).toContain(words.buildVisitor(3, 'card'))
  })

  it('writes the address and the mount as the data attributes the second tag carries, on every page', async () => {
    const { root, out } = await pagesBuilt({ mode: 'card', address: 'mysite.eth', mount: '/repo' })
    const attributes = ' data-mode="card" data-address="mysite.eth" data-mount="/repo"'
    expect(readPageOf(root, 'index.html')).toContain(tags('', attributes))
    expect(readPageOf(root, 'docs/guide/index.html')).toContain(tags('../../', attributes))
    expect(readPageOf(root, 'docs/page.html')).toContain(tags('/', attributes))
    expect(out).toContain(words.buildVisitor(3, 'card'))
  })

  it('leaves the mode out of the tag when it is page, the default, and writes the address alone', async () => {
    const { root } = await pagesBuilt({ address: 'ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi' })
    expect(readPageOf(root, 'index.html')).toContain(tags('', ' data-address="ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi"'))
  })

  it('refuses an address or a mount the page itself would refuse, before the command runs, and writes nothing', async () => {
    for (const gate of [{ address: 'a"b&c.eth' }, { address: 'mysite.com' }, { mount: 'repo' }]) {
      const root = pagesCopy(gate)
      const ran = await run(root, ENV, 'build')
      expect(ran.code, JSON.stringify(gate)).toBe(1)
      expect(ran.out, JSON.stringify(gate)).toEqual([expect.stringMatching(/^problem orivon\.json: gate\.(?:address|mount) must be /)])
      expect(existsSync(join(root, 'dist'))).toBe(false)
      expect(existsSync(join(root, 'build'))).toBe(false)
    }
  })

  it('holds the site outside Orivon, as the gate\'s own tests do: the tags of a built page, read by the second script, hold the page', async () => {
    vi.useFakeTimers()
    try {
      const { root } = await pagesBuilt({ address: 'mysite.eth', mount: '/repo' })
      const second = readPage(readPageOf(root, 'index.html')).elements.find((element) => element.name === 'script' && (element.attrs.get('src') ?? '').endsWith('gate.js'))
      const data = Object.fromEntries([...(second?.attrs ?? [])].filter(([name]) => name.startsWith('data-')).map(([name, value]) => [name.slice(5), value]))
      expect(data).toEqual({ address: 'mysite.eth', mount: '/repo' })
      const sources = { coreSource: readFileSync(join(root, 'dist/orivon-gate/core.js'), 'utf8'), gateSource: readFileSync(join(root, 'dist/orivon-gate/gate.js'), 'utf8') }
      const outside = loadPage({ address: 'https://example.com/repo/', data, ...sources })
      outside.settle()
      expect(outside.world.log).toContain('write')
      expect(outside.controls().map((control) => control.href).find((href) => href?.startsWith('orivon:'))).toBe('orivon:open?u=mysite.eth')
      const inside = loadPage({ address: 'https://example.com/repo/', data, inOrivon: true, ...sources })
      inside.settle()
      expect(inside.host()).toBeUndefined()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('build, with a meta policy on a page', () => {
  const PAGE = (policy: string): string => `<!doctype html>\n<html>\n<head>\n<meta http-equiv="Content-Security-Policy" content="${policy}">\n<title>t</title>\n<script src="./app.js"></script>\n</head>\n<body></body>\n</html>\n`
  const build = async (policy: string): Promise<{ lines: string[], page: string }> => {
    const root = handBuilt({ 'index.html': PAGE(policy), 'app.js': 'export {}\n' }, { 'orivon.json': projectText({ build: { command: 'node make-site.mjs', output: 'build' } }) })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(0)
    return { lines: ran.out, page: readFileSync(join(root, 'dist/index.html'), 'utf8') }
  }

  it('adds \'self\' to a script-src that lists hashes only, and says so with the hint a moved script has', async () => {
    const { lines, page } = await build("script-src 'sha256-AAAA='; style-src 'self'; img-src 'self'")
    expect(page).toContain(`content="script-src 'self' 'sha256-AAAA='; style-src 'self'; img-src 'self'"`)
    expect(lines).toContain(`hint index.html: ${words.pageMetaPolicyPatched(4)}`)
  })

  it('does not edit a policy that would refuse the stylesheet or the mark, and warns once, naming the directive', async () => {
    const { lines, page } = await build("script-src 'self'; style-src 'none'")
    expect(page).toContain(`content="script-src 'self'; style-src 'none'"`)
    expect(lines).toContain(`warning index.html: ${words.pageMetaPolicyVisitor(4, ['style-src'], ['unstyled'])}`)
  })
})

describe('build, when the output holds a folder of the visitor page\'s name', () => {
  const PAGE = '<!doctype html>\n<html>\n<head>\n<title>t</title>\n</head>\n<body></body>\n</html>\n'
  const PROJECT = projectText({ build: { command: 'node make-site.mjs', output: 'build' } })

  it('refuses a folder with other content and names it, writing nothing, so no file of the developer is overwritten', async () => {
    const root = handBuilt({ 'index.html': PAGE, 'orivon-gate/core.js': 'mine' }, { 'orivon.json': PROJECT })
    expect(await run(root, ENV, 'build', '--no-run')).toEqual({ code: 1, out: [`problem build/orivon-gate: ${words.buildVisitorTaken}`], err: [] })
    expect(existsSync(join(root, 'dist'))).toBe(false)
    expect(readFileSync(join(root, 'build/orivon-gate/core.js'), 'utf8')).toBe('mine')
  })

  it('refuses a file of another name in it, as it would a file that differs', async () => {
    const root = handBuilt({ 'index.html': PAGE, 'orivon-gate/extra.txt': 'x' }, { 'orivon.json': PROJECT })
    expect((await run(root, ENV, 'build', '--no-run')).out).toEqual([`problem build/orivon-gate: ${words.buildVisitorTaken}`])
  })

  it('accepts the package\'s own files already there, since writing them changes nothing', async () => {
    const root = handBuilt({ 'index.html': PAGE, ...Object.fromEntries(VISITOR_FILES.map((name) => [`orivon-gate/${name}`, visitorBytes(name)])) }, { 'orivon.json': PROJECT })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(0)
    for (const name of VISITOR_FILES) expect(readFileSync(join(root, 'dist/orivon-gate', name)).equals(visitorBytes(name)), name).toBe(true)
  })

  it('leaves it as it is when the gate is off, since nothing is written there', async () => {
    const root = handBuilt({ 'index.html': PAGE, 'orivon-gate/core.js': 'mine' }, { 'orivon.json': projectText({ build: { command: 'node make-site.mjs', output: 'build' }, gate: 'off' }) })
    expect((await run(root, ENV, 'build', '--no-run')).code).toBe(0)
    expect(readFileSync(join(root, 'dist/orivon-gate/core.js'), 'utf8')).toBe('mine')
  })

  it('leaves the site folder and the record of the last build as they were when it refuses', async () => {
    const { root } = await pagesBuilt()
    const before = snapshotOf(join(root, 'dist'))
    mkdirSync(join(root, 'build/orivon-gate'), { recursive: true })
    writeFileSync(join(root, 'build/orivon-gate/gate.js'), 'mine')
    expect((await run(root, ENV, 'build', '--no-run')).code).toBe(1)
    expect(snapshotOf(join(root, 'dist'))).toEqual(before)
    rmSync(join(root, 'build/orivon-gate'), { recursive: true })
  })
})

describe('build, when a page of the output holds the tags already', () => {
  it('refuses, names the page, and writes nothing, so the tags are never there twice', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html>\n<html>\n<head>\n<title>t</title>\n<script src="orivon-gate/gate.js"></script>\n</head>\n<body></body>\n</html>\n' }, { 'orivon.json': projectText({ build: { command: 'node make-site.mjs', output: 'build' } }) })
    expect(await run(root, ENV, 'build', '--no-run')).toEqual({ code: 1, out: [`problem index.html: ${words.pageVisitorTwice(5, 'orivon-gate/gate.js')}`], err: [] })
    expect(existsSync(join(root, 'dist'))).toBe(false)
  })

  it('builds that page when the gate is off, since nothing is placed', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html>\n<html>\n<head>\n<title>t</title>\n<script src="orivon-gate/gate.js"></script>\n</head>\n<body></body>\n</html>\n' }, { 'orivon.json': projectText({ build: { command: 'node make-site.mjs', output: 'build' }, gate: 'off' }) })
    expect((await run(root, ENV, 'build', '--no-run')).code).toBe(0)
  })
})

describe('build, when no page can take the tags', () => {
  it('writes no folder and no line for a site with no HTML page, since nothing would load it', async () => {
    const root = handBuilt({ 'app.js': 'export {}\n' }, { 'orivon.json': projectText({ build: { command: 'node make-site.mjs', output: 'build' }, entry: 'app.js' }) })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(0)
    expect(existsSync(join(root, 'dist/orivon-gate'))).toBe(false)
    expect(ran.out.some((line) => line.startsWith('Visitor page'))).toBe(false)
  })

  it('leaves a page whose <base> is outside the site as written, and counts only the pages that took the tags', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html>\n<head><title>t</title></head>\n<body></body>\n', 'other.html': '<!doctype html>\n<head><base href="https://cdn.example/"><title>o</title></head>\n<body></body>\n' }, { 'orivon.json': projectText({ build: { command: 'node make-site.mjs', output: 'build' } }) })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(0)
    expect(ran.out).toContain(words.buildVisitor(1, 'page'))
    expect(readFileSync(join(root, 'dist/other.html'), 'utf8')).toBe('<!doctype html>\n<head><base href="https://cdn.example/"><title>o</title></head>\n<body></body>\n')
  })
})
