// The visitor page's wait for the grant, on the side of `build`: the second tag is marked `data-wait="grant"` where the site's code needs its
// permissions before it runs (the manifest declares a capability, or the source imports a module of Node or `electron`), and the link to the
// manifest goes ahead of the two tags, since a page the visitor page holds reads nothing after them and Orivon finds the manifest by that link.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { sourceOf } from '../src/bundle/build-source.ts'
import { fitPage } from '../src/bundle/page.ts'
import { visitorOptions, visitorTags, waitsForGrant } from '../src/bundle/visitor.ts'
import type { Detection, Use } from '../src/detect/types.ts'
import { NO_DETECTION } from '../src/manifest/compose.ts'
import { loadProject } from '../src/project.ts'
import { run } from './bundle-support.ts'
import { ENV, pagesCopy, projectFile } from './build-support.ts'

vi.setConfig({ testTimeout: 300_000 })

const use = (module: string, own = true): Use => ({ module, member: null, args: [], file: own ? 'src/App.tsx' : 'node_modules/a/index.js', line: 1, column: 1, own, package: own ? null : 'a', role: 'page' })
const detected = (...modules: string[]): Detection => ({ ...NO_DETECTION, uses: modules.map((module) => use(module)) })
const link = (href: string): string => `<link rel="orivon-manifest" href="${href}">`
const OPTIONS = visitorOptions({ mode: 'page', address: 'mysite.eth' })
const TAGS = visitorTags('', { mode: 'page', address: 'mysite.eth' })

describe('whether a site waits for its permissions', () => {
  it('does where the manifest declares a capability, whichever it is', () => {
    for (const capabilities of [{ fs: {} }, { fetch: {} }, { net: { tcp: { connect: ['example.com:443'] } } }, { secrets: {} }]) {
      expect(waitsForGrant(capabilities, NO_DETECTION), JSON.stringify(capabilities)).toBe(true)
    }
  })

  it('does where the source imports a module of Node or electron, in its own code or in a package\'s', () => {
    for (const module of ['fs', 'fs/promises', 'path', 'events', 'sqlite', 'electron']) expect(waitsForGrant({}, detected(module)), module).toBe(true)
    expect(waitsForGrant(undefined, { ...NO_DETECTION, uses: [use('stream', false)] })).toBe(true)
  })

  it('does not for a site that declares nothing and uses only the page\'s own APIs and orivon', () => {
    expect(waitsForGrant(undefined, NO_DETECTION)).toBe(false)
    expect(waitsForGrant({}, detected('web', 'orivon'))).toBe(false)
  })

  it('is what the manifest `build` composes says, with what detection found', () => {
    const loaded = loadProject(pagesCopy())
    if (loaded.project === undefined) throw new Error(JSON.stringify(loaded.findings))
    expect(sourceOf(loaded.project, NO_DETECTION).source?.waits).toBe(false)
    expect(sourceOf(loaded.project, detected('path')).source?.waits).toBe(true)
    expect(sourceOf(loaded.project, { ...NO_DETECTION, capabilities: { fs: {} } }).source?.waits).toBe(true)
  })
})

describe('the mark on the second tag', () => {
  it('is data-wait="grant", after the other attributes, only where the site waits', () => {
    expect(visitorTags('', { mode: 'page', wait: true })).toBe('<script src="orivon-gate/core.js"></script><script src="orivon-gate/gate.js" data-wait="grant"></script>')
    expect(visitorTags('a/', { mode: 'card', address: 'mysite.eth', mount: '/repo', wait: true })).toContain(' data-mode="card" data-address="mysite.eth" data-mount="/repo" data-wait="grant"></script>')
    expect(visitorTags('', { mode: 'page', wait: false })).toBe(visitorTags('', { mode: 'page' }))
    expect(visitorTags('', { mode: 'page' })).not.toContain('data-wait')
  })
})

describe('the link to the manifest, where the visitor page is placed', () => {
  const fitted = (head: string, path = 'index.html', body = ''): string => fitPage(`<!doctype html><html><head><title>t</title>${head}</head><body>${body}</body></html>`, path, OPTIONS).text

  it('stands just ahead of the two tags, which stand ahead of the first script or stylesheet of the head', () => {
    for (const code of ['<script src="app.js"></script>', '<link rel="stylesheet" href="app.css">', '<script type="module" src="app.js"></script>']) {
      expect(fitted(`<meta name="x">${code}`), code).toContain(`<meta name="x">${link('.well-known/orivon.json')}${TAGS}${code}`)
    }
  })

  it('stands ahead of the tags at the end of the head where the head has no code, and at its end where the first code is in the body', () => {
    expect(fitted('<meta name="x">')).toContain(`<meta name="x">${link('.well-known/orivon.json')}${TAGS}</head>`)
    const inBody = fitted('', 'index.html', '<script src="app.js"></script>')
    expect(inBody).toContain(`<title>t</title>${link('.well-known/orivon.json')}</head>`)
    expect(inBody.indexOf('orivon-manifest')).toBeLessThan(inBody.indexOf('orivon-gate/core.js'))
  })

  it('is written for the folder that applies where it stands, a <base> ahead of it included', () => {
    expect(fitted('<script src="app.js"></script>', 'docs/index.html')).toContain(`${link('../.well-known/orivon.json')}${visitorTags('docs/', { mode: 'page', address: 'mysite.eth' })}<script`)
    expect(fitted('<base href="/"><script src="./app.js"></script>', 'inbox/index.html')).toContain(`<base href="/">${link('/.well-known/orivon.json')}<script src="/orivon-gate/core.js">`)
  })

  it('stands on a line of its own ahead of the tags in a page written on several lines', () => {
    const page = '<!doctype html>\n<html>\n<head>\n  <title>t</title>\n  <link rel="stylesheet" href="a.css">\n</head>\n<body>\n</body>\n</html>\n'
    expect(fitPage(page, 'index.html', OPTIONS).text).toContain(`  <title>t</title>\n  ${link('.well-known/orivon.json')}\n  ${TAGS}\n  <link rel="stylesheet" href="a.css">\n</head>`)
  })

  it('is placed ahead of the tags as well where the page\'s own link stands behind them, which a held page never reads, and not where it stands ahead', () => {
    const behind = fitted(`<script src="app.js"></script>${link('/.well-known/orivon.json')}`)
    expect(behind).toContain(`${link('.well-known/orivon.json')}${TAGS}<script src="app.js"></script>${link('/.well-known/orivon.json')}`)
    expect(fitPage(`<head>${link('elsewhere.json')}<script src="a.js"></script></head>`, 'index.html', OPTIONS).findings.map((found) => found.level)).toEqual(['warning'])
    expect(fitPage(`<head><script src="a.js"></script>${link('elsewhere.json')}</head>`, 'index.html', OPTIONS).findings).toEqual([])
    const ahead = fitted(`${link('.well-known/orivon.json')}<script src="app.js"></script>`)
    expect(ahead.split('orivon-manifest')).toHaveLength(2)
    expect(ahead).toContain(`${link('.well-known/orivon.json')}${TAGS}<script src="app.js"></script>`)
  })

  it('stays where it was put on a second pass, and at the end of the head where no visitor page is placed', () => {
    const once = fitted('<script src="app.js"></script>')
    expect(fitPage(once, 'index.html').text).toBe(once)
    expect(fitPage('<head><title>t</title><script src="app.js"></script></head>', 'index.html').text).toBe(`<head><title>t</title><script src="app.js"></script>${link('.well-known/orivon.json')}</head>`)
    expect(fitPage('<head><title>t</title><script src="app.js"></script></head>', 'index.html', visitorOptions({ mode: 'off' })).text).toBe(`<head><title>t</title><script src="app.js"></script>${link('.well-known/orivon.json')}</head>`)
  })
})

describe('build', () => {
  const index = (root: string): string => readFileSync(join(root, 'dist', 'index.html'), 'utf8')

  it('marks the tag of a site whose manifest declares a capability, and of no other, with the link to the manifest ahead of the tags', async () => {
    const plain = pagesCopy()
    const declaring = pagesCopy()
    projectFile(declaring, { capabilities: { fs: {} } })
    for (const root of [plain, declaring]) expect((await run(root, ENV, 'build')).code, root).toBe(0)
    expect(index(plain)).not.toContain('data-wait')
    expect(index(declaring)).toContain('<script src="orivon-gate/gate.js" data-wait="grant"></script>')
    for (const root of [plain, declaring]) expect(index(root).indexOf('orivon-manifest'), root).toBeLessThan(index(root).indexOf('orivon-gate/core.js'))
  })
})
