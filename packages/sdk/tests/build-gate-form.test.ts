// What `build` writes of its own addresses (the visitor page's two scripts, the link to the manifest) into pages of each kind: from the root
// where a page's own scripts are, so that the entry answered at `/inbox/42` finds them, and relative to the page otherwise. The tree is shaped
// like a framework's build: an entry that names `/assets/...`, or `./assets/...`, a page in a folder, a page that loads nothing.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { carriesVisitor, visitorNoscript } from '../src/bundle/visitor.ts'
import { missingFileFindings } from '../src/rules/reach-missing.ts'
import { pageReferences } from '../src/rules/reach-refs.ts'
import { diskSite } from '../src/site.ts'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { ENV, handBuilt, projectText, snapshotOf, treeOf } from './build-support.ts'

vi.setConfig({ testTimeout: 60_000 })

const ASSETS = { 'assets/index-DGNrK5qb.js': 'export {}\n', 'assets/index-BRWKFkDe.css': 'body { margin: 0 }\n', 'favicon.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>\n' }
const page = (own: string): string => `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />\n    <title>app</title>\n${own}  </head>\n  <body>\n    <div id="root"></div>\n  </body>\n</html>\n`
const own = (prefix: string): string => `    <script type="module" crossorigin src="${prefix}assets/index-DGNrK5qb.js"></script>\n    <link rel="stylesheet" crossorigin href="${prefix}assets/index-BRWKFkDe.css">\n`

/** An inline script ahead of the page's own files, which `build` moves into a file named from the root or beside the page, as the page's own files are. */
const INLINE = '    <script>window.config = { api: 1 }</script>\n'
const ROOT_TAGS = '<script src="/orivon-gate/core.js"></script><script src="/orivon-gate/gate.js" data-address="mysite.eth"></script>'
const ROOT_LINK = '<link rel="orivon-manifest" href="/.well-known/orivon.json">'
const tagsFrom = (up: string): string => `<script src="${up}orivon-gate/core.js"></script><script src="${up}orivon-gate/gate.js" data-address="mysite.eth"></script>`
const linkFrom = (up: string): string => `<link rel="orivon-manifest" href="${up}.well-known/orivon.json">`

/** A project whose `build/` holds `dist`, built with `--no-run`, its gate naming an address (so `check` has no hint to say of it) unless `gate` says otherwise. */
async function built (dist: Record<string, string | Buffer>, gate: unknown = { address: 'mysite.eth' }): Promise<string> {
  const root = handBuilt(dist, { 'orivon.json': projectText({ build: { command: 'node make-site.mjs', output: 'build' }, gate }) })
  const ran = await run(root, ENV, 'build', '--no-run')
  expect(ran.out.filter((line) => /^(?:problem|warning) /.test(line))).toEqual([])
  expect(ran.code).toBe(0)
  return root
}
const read = (root: string, path: string): string => readFileSync(join(root, 'dist', path), 'utf8')

describe('build, for a tree shaped like a framework\'s build', () => {
  it('writes all three addresses from the root in an entry whose own files are, so a route of two parts finds them', async () => {
    const root = await built({ 'index.html': page(own('/')), ...ASSETS })
    const text = read(root, 'index.html')
    expect(text).toContain(`    <title>app</title>\n    ${ROOT_LINK}\n    ${ROOT_TAGS}\n    <script type="module" crossorigin src="/assets/index-DGNrK5qb.js">`)
    expect(text.split('orivon-manifest')).toHaveLength(2)
    expect(text).not.toMatch(/(?:src|href)="(?:\.\.\/)*(?:orivon-gate|\.well-known)/)
    expect(carriesVisitor(text, 'index.html')).toBe(true)
  })

  it('writes them relative to the page when the entry\'s own files are, as it always did', async () => {
    const root = await built({ 'index.html': page(own('./')), ...ASSETS })
    const text = read(root, 'index.html')
    expect(text).toContain(`    <title>app</title>\n    ${linkFrom('')}\n    ${tagsFrom('')}\n    <script type="module" crossorigin src="./assets/index-DGNrK5qb.js">`)
    expect(text).not.toMatch(/(?:src|href)="\/(?:orivon-gate|\.well-known)/)
  })

  it.each([['from the root', '/', '/about/index.inline.', '/index.inline.'], ['relative', './', './index.inline.', './index.inline.']])('names the files its moved scripts go into as it names the tags, %s, and the files are there', async (_form, prefix, deep, shallow) => {
    const root = await built({ 'index.html': page(`${INLINE}${own(prefix)}`), 'about/index.html': page(`${INLINE}${own(prefix === '/' ? '/' : '../')}`), ...ASSETS })
    for (const [path, start, folder] of [['index.html', shallow, ''], ['about/index.html', deep, 'about/']] as const) {
      const text = read(root, path)
      const src = new RegExp(`<script src="(${start.replace(/[./]/g, '\\$&')}[0-9a-f]{12}\\.js)">`).exec(text)?.[1] ?? ''
      expect(src, `${path}: ${text}`).not.toBe('')
      expect(read(root, `${folder}${src.slice(src.lastIndexOf('/') + 1)}`)).toBe('window.config = { api: 1 }')
    }
  })

  it('decides for each page by what the page itself loads: a page in a folder with root addresses has them from the root, one with relative addresses climbs, one that loads nothing climbs', async () => {
    const root = await built({
      'index.html': page(own('/')),
      'docs/guide/index.html': page(own('/')),
      'docs/note.html': page(own('../')),
      'about/index.html': '<!doctype html>\n<html>\n  <head>\n    <title>about</title>\n  </head>\n  <body>\n    <p>nothing to load</p>\n  </body>\n</html>\n',
      ...ASSETS
    })
    expect(read(root, 'docs/guide/index.html')).toContain(`    ${ROOT_LINK}\n    ${ROOT_TAGS}\n`)
    expect(read(root, 'docs/note.html')).toContain(`    ${linkFrom('../')}\n    ${tagsFrom('../')}\n`)
    expect(read(root, 'about/index.html')).toContain(`    <title>about</title>\n    ${linkFrom('../')}\n    ${tagsFrom('../')}\n  </head>`)
  })

  it('changes no other byte of a page: each page is the one built with the visitor page off, with the tags and the text put in and the link to the manifest ahead of the tags', async () => {
    const dist = { 'index.html': page(own('/')), 'docs/guide/index.html': page(own('../../')), ...ASSETS }
    const off = await built(dist, 'off')
    const placed = await built(dist)
    const put = (path: string, tags: string, link: string): string => read(off, path).replace(`    ${link}\n  </head>`, '  </head>').replace('    <script type="module"', `    ${link}\n    ${tags}\n    <script type="module"`).replace('<body>', `<body>${visitorNoscript().trim()}`)
    expect(read(placed, 'index.html')).toBe(put('index.html', ROOT_TAGS, ROOT_LINK))
    expect(read(placed, 'docs/guide/index.html')).toBe(put('docs/guide/index.html', tagsFrom('../../'), linkFrom('../../')))
    expect(read(off, 'index.html')).toContain(`${ROOT_LINK}\n  </head>`)
  })
})

describe('build, run again over the same folder', () => {
  it.each([['from the root', '/', '/'], ['relative', './', '../']])('writes the same bytes, %s, and a tree that hash --check accepts', async (_name, prefix, deeper) => {
    const root = await built({ 'index.html': page(`${INLINE}${own(prefix)}`), 'about/index.html': page(`${INLINE}${own(deeper)}`), ...ASSETS })
    const first = snapshotOf(join(root, 'dist'))
    const again = await run(root, ENV, 'build', '--no-run')
    expect(again.code).toBe(0)
    expect(snapshotOf(join(root, 'dist'))).toEqual(first)
    expect((await run(root, ENV, 'hash', '--check')).code).toBe(0)
  })

  it.each([['from the root', '/', '/'], ['relative', './', '../']])('changes no byte of a page of its own output when it is built again with the visitor page off, %s', async (_name, prefix, deeper) => {
    const first = await built({ 'index.html': page(`${INLINE}${own(prefix)}`), 'docs/index.html': page(`${INLINE}${own(deeper)}`), ...ASSETS })
    const dist = Object.fromEntries(treeOf(join(first, 'dist')).filter((path) => !path.startsWith('.well-known/')).map((path) => [path, readFileSync(join(first, 'dist', path))]))
    const second = await built(dist, 'off')
    for (const path of ['index.html', 'docs/index.html']) expect(read(second, path), path).toBe(read(first, path))
  })
})

describe('check, for a tree whose tags are in either form', () => {
  /** What `check` says of a tree. A line a finding names is the line in the page as built, which holds the visitor page's lines, so the numbers are not compared. */
  const checked = async (root: string): Promise<{ code: number, out: string[] }> => {
    const ran = await run(root, ENV, 'check')
    return { code: ran.code, out: ran.out.map((line) => line.replace(/\bon line \d+/g, 'on line N')) }
  }

  it.each([['from the root', '/', '/'], ['relative', './', '../']])('says the same of the pages with the visitor page as of the pages without it, and names none of its files, %s', async (_name, prefix, deeper) => {
    const dist = { 'index.html': page(own(prefix)), 'docs/index.html': page(own(deeper)), ...ASSETS }
    const without = await checked(await built(dist, 'off'))
    const placed = await checked(await built(dist))
    expect(placed.out.filter((line) => /orivon-gate|orivon\.json|visitor/i.test(line))).toEqual([])
    expect(placed).toEqual(without)
  })

  // What a framework's default output looks like without an icon, so the visitor page's tags, which `build` puts ahead of the first script, are the first address the page holds.
  const bare = (code: string, prefix: string): string => page(`${code}${own(prefix)}`).replace(/ *<link rel="icon"[^\n]*\n/, '')
  const SDKS = /(?:^|[^\w.])\/(?:orivon-gate|\.well-known)\/|\.(?:inline|handlers|early)\.[0-9a-f]{12}\.js/

  /** A hint as `checked` reads it, with the line number, which the visitor page's lines move, left out. */
  const said = (sentence: string): string => `hint index.html: ${sentence.replace(/on line \d+/, 'on line N')}`
  const OWN_FIRST = '/assets/index-DGNrK5qb.js'

  it.each([['no script of its own ahead of the module script', ''], ['an inline script ahead of it, which build moves into a file', INLINE]])('names the page\'s own first address in what it says of a site written from the root, never the visitor page\'s tags, the manifest link or a moved file, with %s', async (_with, code) => {
    const ran = await checked(await built({ 'index.html': bare(code, '/'), ...ASSETS }))
    expect(ran.out, ran.out.join('\n')).toContain(said(words.reachFromRoot(OWN_FIRST, 0)))
    expect(ran.out.filter((line) => /writes its addresses from the root/.test(line))).toHaveLength(1)
    expect(ran.out.filter((line) => SDKS.test(line)), ran.out.join('\n')).toEqual([])
  })

  it.each([['its own files from the root', ''], ['the same and an inline script ahead of its module script', INLINE]])('says no word of an entry page that loads its own files relatively when the tags and the files are from the root, a page with %s', async (_with, code) => {
    const ran = await checked(await built({ 'index.html': bare(code, '/'), ...ASSETS }))
    expect(ran.out.filter((line) => /entry page/.test(line)), ran.out.join('\n')).toEqual([])
  })

  it.each([['relative own files', ''], ['relative own files and an inline script ahead of them', INLINE]])('names, in what it says of an entry page that loads its files relatively, the page\'s own first address and none the SDK wrote, a page with %s', async (_with, code) => {
    const ran = await checked(await built({ 'index.html': bare(code, './'), ...ASSETS }))
    expect(ran.out, ran.out.join('\n')).toContain(said(words.reachEntryRelative('./assets/index-DGNrK5qb.js', 0)))
    expect(ran.out.filter((line) => /entry page/.test(line))).toHaveLength(1)
    expect(ran.out.filter((line) => SDKS.test(line)), ran.out.join('\n')).toEqual([])
  })

  it('finds a page whose tags lead to a file the folder lacks, in either form, and names the file', async () => {
    for (const prefix of ['/', './']) {
      const root = await built({ 'index.html': page(own(prefix)), ...ASSETS })
      const site = diskSite(join(root, 'dist'))
      const files = site.files()
      expect(missingFileFindings(site, files), prefix).toEqual([])
      const lacking = missingFileFindings(site, files.filter((file) => file !== 'orivon-gate/gate.js'))
      expect(lacking.map((found) => found.file), prefix).toEqual(['index.html'])
      expect(lacking[0]?.what, prefix).toContain(prefix === '/' ? '/orivon-gate/gate.js' : 'orivon-gate/gate.js')
    }
  })
})

describe('the addresses a page names, read by the rules that count a page\'s own files', () => {
  const head = (prefix: string): string => `<head>${tagsFrom(prefix)}${linkFrom(prefix)}<script src="${prefix}app.js"></script></head>`

  it.each([['from the root', '/', 'index.html'], ['relative', '../', 'docs/index.html']])('leave out the addresses build wrote of its own, %s, and keep the page\'s', (_name, prefix, path) => {
    const text = head(prefix)
    expect(pageReferences(text, { path }).references.map((one) => one.address)).toEqual([`${prefix}app.js`])
    expect(pageReferences(text, { path, own: true }).references.map((one) => one.address)).toEqual([`${prefix}orivon-gate/core.js`, `${prefix}orivon-gate/gate.js`, `${prefix}.well-known/orivon.json`, `${prefix}app.js`])
  })

  it('keep a script of the page that has the name of one of the SDK\'s in another folder', () => {
    const text = '<head><script src="/assets/orivon-gate/core.js"></script><script src="/orivon-gate/other.js"></script><link href="/x/.well-known/orivon.json"></head>'
    expect(pageReferences(text, { path: 'index.html' }).references.map((one) => one.address)).toEqual(['/assets/orivon-gate/core.js', '/orivon-gate/other.js', '/x/.well-known/orivon.json'])
  })
})
