// `start` for a site whose code needs its permissions: each page it serves waits for the grant as the built page does. The visitor
// page's two tags, marked as `build` marks them, stand ahead of every script of the site, so in Orivon nothing of the site runs
// before the person has answered. Whether the site waits is read from the project as `start` serves it now: an edit that adds its
// first permission makes the next load wait, one that takes the last away stops it, and each is said in one line, once.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { readPage } from '../src/bundle/page-read.ts'
import { VISITOR_FILES, visitorBytes } from '../src/bundle/visitor.ts'
import { RELOAD_TAG } from '../src/dev/proxy-reload.ts'
import * as words from '../src/words.ts'
import { loadPage } from '../../site/tests/gate-dom.ts'
import { sharedCore } from '../../site/tests/gate-harness.ts'
import { folderOf } from './adapter-support.ts'
import { ENV, fakeProject, start, unusedPort } from './dev-site-support.ts'
import type { Started } from './dev-site-support.ts'
import { SHIM } from './own-bundler-support.ts'
import { saveByRename, within } from './save-by-rename.ts'

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

const WAIT_SCRIPT = '/orivon-start/wait/reload.js'
const WAIT_EVENTS = '/orivon-start/wait/events'
const GATE_WORDS = sharedCore().WORDS as Record<string, string>
const NEEDS_A_SERVER = "import http from 'node:http'\nhttp.createServer((req, res) => { res.end('hello') }).listen(8080)\n"
const NEEDS_NOTHING = "document.title = 'no permission'\n"
const PAGE = '<!doctype html>\n<html>\n<head>\n<title>Shop</title>\n<script src="plain.js"></script>\n</head>\n<body>\n<p id="out"></p>\n<script type="module" src="./main.js"></script>\n</body>\n</html>\n'

/** A folder of pages whose module script is `main`, with `settings` in its `orivon.json`. */
const pages = (main: string, settings: Record<string, unknown> = {}): string => folderOf({
  'orivon.json': JSON.stringify({ framework: 'html', ...settings }),
  'package.json': '{ "name": "acme-shop", "version": "1.0.0" }',
  'index.html': PAGE,
  'plain.js': 'window.plain = true\n',
  'main.js': main
})

async function started (root: string, argv: readonly string[] = []): Promise<Started & { base: string }> {
  const run = await start(root, argv, { quietMs: 20 }, { env: { ...ENV, ORIVON_SHIM_ROOT: SHIM } })
  await Promise.race([run.line((line) => line.startsWith('Web3site ready') || line.startsWith('Open http')), run.done.then((code) => { throw new Error(`start ended with ${String(code)}: ${run.out.join(' | ')}`) })])
  return { ...run, base: `http://127.0.0.1:${String(run.port)}` }
}

const text = async (base: string, path: string): Promise<string> => (await fetch(`${base}${path}`, { headers: { accept: 'text/html', 'sec-fetch-dest': 'document' } })).text()
/** The addresses of the scripts a page loads, in the order it loads them. */
const scripts = (page: string): string[] => readPage(page).elements.filter((element) => element.name === 'script' && element.attrs.has('src')).map((element) => element.attrs.get('src') as string)
/** The data attributes of the visitor page's second tag, as that script reads them. */
function gateData (page: string): Record<string, string> {
  const second = readPage(page).elements.find((element) => element.name === 'script' && (element.attrs.get('src') ?? '').endsWith('orivon-gate/gate.js'))
  return Object.fromEntries([...(second?.attrs ?? [])].filter(([name]) => name.startsWith('data-')).map(([name, value]) => [name.slice(5), value]))
}

/** The page at `base` run in the gate's own page, with the tag the page carries and the two scripts `start` serves: in Orivon before the grant, in Orivon after it, and in another browser. */
async function gateRuns (base: string, page: string): Promise<{ before: ReturnType<typeof loadPage>, granted: ReturnType<typeof loadPage>, visitor: ReturnType<typeof loadPage> }> {
  const sources = { coreSource: await (await fetch(`${base}/orivon-gate/core.js`)).text(), gateSource: await (await fetch(`${base}/orivon-gate/gate.js`)).text() }
  expect(sources.coreSource).toBe(visitorBytes('core.js').toString('utf8'))
  expect(sources.gateSource).toBe(visitorBytes('gate.js').toString('utf8'))
  const data = gateData(page)
  vi.useFakeTimers()
  try {
    const all = { before: loadPage({ address: `${base}/`, data, inOrivon: true, ...sources }), granted: loadPage({ address: `${base}/`, data, inOrivon: true, process: true, ...sources }), visitor: loadPage({ address: `${base}/`, data, ...sources }) }
    for (const one of Object.values(all)) one.settle()
    return all
  } finally {
    vi.useRealTimers()
  }
}

/** The next event of the stream at `url`, each time it is called. */
async function events (url: string): Promise<{ next: () => Promise<string>, close: () => void }> {
  const stop = new AbortController()
  const answer = await fetch(url, { signal: stop.signal })
  expect(answer.headers.get('content-type')).toBe('text/event-stream')
  const reader = (answer.body as ReadableStream<Uint8Array>).getReader()
  const decoder = new TextDecoder()
  let held = ''
  return {
    next: async () => {
      for (;;) {
        const end = held.indexOf('\n\n')
        if (end !== -1) {
          const event = held.slice(0, end)
          held = held.slice(end + 2)
          return event
        }
        const { value, done } = await reader.read()
        if (done) throw new Error('the stream ended')
        held += decoder.decode(value, { stream: true })
      }
    },
    close: () => { stop.abort() }
  }
}

describe('start for a folder of pages whose code needs a permission', () => {
  it('serves each page with the link to the manifest, the script that reloads a waiting page and the visitor page\'s two tags ahead of every script of the site, and the gate holds it in Orivon until the grant', async () => {
    const run = await started(pages(NEEDS_A_SERVER))
    const page = await text(run.base, '/')
    const loaded = scripts(page)
    expect(loaded.slice(0, 5)).toEqual([WAIT_SCRIPT, 'orivon-gate/core.js', 'orivon-gate/gate.js', '/orivon-start/reload.js', 'plain.js'])
    expect(loaded).toHaveLength(6)
    expect(loaded[5], 'the module the page names, bundled with the shim').toMatch(/^\.\/main\.[0-9a-f]{8}\.js$/)
    expect(gateData(page)).toEqual({ wait: 'grant' })
    expect(page.indexOf('<link rel="orivon-manifest"')).toBeGreaterThan(-1)
    expect(page.indexOf('<link rel="orivon-manifest"')).toBeLessThan(page.indexOf(WAIT_SCRIPT))
    expect(page.split(RELOAD_TAG)).toHaveLength(2)

    const { before, granted, visitor } = await gateRuns(run.base, page)
    expect(before.world.log.filter((entry) => entry === 'write'), 'the parser is held ahead of every script of the site: none runs, so none throws').toHaveLength(1)
    expect(before.world.errors).toEqual([])
    expect(before.all().find((node) => node.getAttribute('class') === 'title')?.textContent).toBe(GATE_WORDS['waiting'])
    expect(granted.host()).toBeUndefined()
    expect(granted.world.log).not.toContain('write')
    expect(visitor.all().find((node) => node.getAttribute('class') === 'title')?.textContent).toBe(GATE_WORDS['title'])

    for (const name of VISITOR_FILES) expect(Buffer.from(await (await fetch(`${run.base}/orivon-gate/${name}`)).arrayBuffer()).equals(visitorBytes(name)), name).toBe(true)
    expect(run.out.filter((line) => line === words.startWaits || line === words.startWaitsNoMore), 'a site that waits from the start is told nothing more than its Permissions block').toEqual([])
  })

  it('places nothing with gate off, as build places nothing: the site is not held', async () => {
    const run = await started(pages(NEEDS_A_SERVER, { gate: 'off' }))
    const page = await text(run.base, '/')
    expect(scripts(page).slice(0, 2)).toEqual(['/orivon-start/reload.js', 'plain.js'])
    expect(page).not.toContain('orivon-gate')
  })

  it('carries the mode of the project\'s gate', async () => {
    const run = await started(pages(NEEDS_A_SERVER, { gate: { mode: 'card', address: 'shop.eth' } }))
    expect(gateData(await text(run.base, '/'))).toEqual({ mode: 'card', wait: 'grant' })
  })
})

describe('start for a folder of pages whose code needs no permission', () => {
  it('serves each page as it did: no tag of the visitor page, and nothing waits', async () => {
    const run = await started(pages(NEEDS_NOTHING))
    const page = await text(run.base, '/')
    expect(scripts(page).slice(0, 2)).toEqual(['/orivon-start/reload.js', 'plain.js'])
    expect(page).not.toContain('orivon-gate')
    expect(page).not.toContain(WAIT_SCRIPT)
    expect((await fetch(`${run.base}/orivon-gate/gate.js`)).status).toBe(404)
  })

  it('waits from the next load once an edit adds its first permission, and stops once an edit takes the last away: each said in one line, once, and a waiting page is told to load again', async () => {
    const root = pages(NEEDS_NOTHING)
    const run = await started(root)
    expect(await text(run.base, '/')).not.toContain('orivon-gate')

    writeFileSync(join(root, 'main.js'), NEEDS_A_SERVER)
    expect(await run.line((line) => line === words.startWaits)).toBe(words.startWaits)
    const waiting = await text(run.base, '/')
    expect(scripts(waiting).slice(0, 3)).toEqual([WAIT_SCRIPT, 'orivon-gate/core.js', 'orivon-gate/gate.js'])
    expect(gateData(waiting)).toEqual({ wait: 'grant' })

    const stream = await events(`${run.base}${WAIT_EVENTS}`)
    const first = await stream.next()
    writeFileSync(join(root, 'notes.md'), 'an edit that changes nothing the site asks for\n')
    writeFileSync(join(root, 'main.js'), NEEDS_NOTHING)
    expect(await run.line((line) => line === words.startWaitsNoMore)).toBe(words.startWaitsNoMore)
    const second = await stream.next()
    expect(second).toMatch(/^data: \S+$/)
    expect(second, 'the page that waited loads again').not.toBe(first)
    stream.close()
    expect(await text(run.base, '/')).not.toContain('orivon-gate')

    for (let load = 0; load < 3; load += 1) await text(run.base, '/')
    expect(run.out.filter((line) => line === words.startWaits)).toHaveLength(1)
    expect(run.out.filter((line) => line === words.startWaitsNoMore)).toHaveLength(1)
  })

  it('hears a file saved by rename, as `sed -i` and editors that save safely do, and the edit written in place after it', async () => {
    const root = pages(NEEDS_NOTHING)
    const run = await started(root)
    saveByRename(join(root, 'main.js'), NEEDS_A_SERVER)
    expect(await within(run.line((line) => line === words.startWaits), 'the save by rename that adds a permission')).toBe(words.startWaits)
    writeFileSync(join(root, 'main.js'), NEEDS_NOTHING)
    expect(await within(run.line((line) => line === words.startWaitsNoMore), 'the edit written in place after it, that takes the permission away')).toBe(words.startWaitsNoMore)
    expect(await text(run.base, '/')).not.toContain('orivon-gate')
  })
})

describe('start for a project whose own command is its dev server', () => {
  const withCapabilities = (root: string, capabilities: Record<string, unknown>): void => {
    const file = JSON.parse(readFileSync(join(root, 'orivon.json'), 'utf8')) as Record<string, unknown>
    writeFileSync(join(root, 'orivon.json'), JSON.stringify({ ...file, capabilities }))
  }

  it('holds each page of a site whose orivon.json declares a permission, and reads the file again at every page', async () => {
    const root = fakeProject(await unusedPort())
    withCapabilities(root, { fs: { quotaBytes: 1048576 } })
    const run = await started(root)
    const page = await text(run.base, '/')
    expect(scripts(page).slice(0, 3)).toEqual([WAIT_SCRIPT, 'orivon-gate/core.js', 'orivon-gate/gate.js'])
    expect(scripts(page)[3], 'the script of the page, moved into a file, behind the tags').toMatch(/^\.\/index\.inline\.[0-9a-f]{12}\.js$/)
    const { before } = await gateRuns(run.base, page)
    expect(before.world.log.filter((entry) => entry === 'write')).toHaveLength(1)

    const stream = await events(`${run.base}${WAIT_EVENTS}`)
    const first = await stream.next()
    withCapabilities(root, {})
    expect(await run.line((line) => line === words.startWaitsNoMore)).toBe(words.startWaitsNoMore)
    expect(await stream.next()).not.toBe(first)
    stream.close()
    expect(await text(run.base, '/')).not.toContain('orivon-gate')

    withCapabilities(root, { fs: { quotaBytes: 1048576 } })
    expect(await run.line((line) => line === words.startWaits)).toBe(words.startWaits)
    expect(gateData(await text(run.base, '/'))).toEqual({ wait: 'grant' })
    expect(run.out.filter((line) => line === words.startWaits || line === words.startWaitsNoMore)).toHaveLength(2)
  })

  it('holds nothing for a site that declares none', async () => {
    const run = await started(fakeProject(await unusedPort()))
    const page = await text(run.base, '/')
    expect(page).not.toContain('orivon-gate')
    expect(page).not.toContain(WAIT_SCRIPT)
  })
})
