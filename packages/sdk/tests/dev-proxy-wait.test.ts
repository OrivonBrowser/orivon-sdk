// A site that waits for its permissions, behind the proxy: each page it sends carries the visitor page's two tags, marked as `build`
// marks them, ahead of every script of the site and of the dev server, behind the link to the manifest and the one script that reloads
// a waiting page. The proxy answers the seven files of the visitor page and that script itself, and a stream that tells a page when what
// the site asks for changed. Whether the site waits is read at every page, so an edit shows on the next load.
import { describe, expect, it, vi } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { readPage } from '../src/bundle/page-read.ts'
import { VISITOR_FILES, visitorBytes, visitorTags } from '../src/bundle/visitor.ts'
import { startDevProxy } from '../src/dev/proxy.ts'
import type { DevProxy, PageHook } from '../src/dev/proxy.ts'
import { RELOAD_CODE } from '../src/dev/proxy-reload.ts'
import * as words from '../src/words.ts'
import { loadPage } from '../../site/tests/gate-dom.ts'
import { sharedCore } from '../../site/tests/gate-harness.ts'
import { DOCUMENT, MANIFEST, ask, fake, later, page } from './dev-proxy-support.ts'
import type { Answer } from './dev-proxy-support.ts'

const HTML = { 'content-type': 'text/html; charset=utf-8' }
const PAGE = '<!doctype html><html><head><title>t</title><script type="module" src="/@dev/client"></script></head><body><script type="module" src="/src/main.js"></script></body></html>'
const WAIT_SCRIPT = '/orivon-start/wait/reload.js'
const WAIT_EVENTS = '/orivon-start/wait/events'
const FROM_DEV = 'the dev server answered this'
const GATE_WORDS = sharedCore().WORDS as Record<string, string>

/** A dev server that answers `text` for every page, and a line of its own for anything else. */
const serves = (text: string): Answer => (req, res) => {
  if ((req.headers.accept ?? '').includes('text/html')) res.writeHead(200, HTML).end(text)
  else res.writeHead(200, { 'content-type': 'text/plain' }).end(FROM_DEV)
}

interface Waiting {
  port: number
  proxy: DevProxy
  lines: string[]
  /** What the site is now: changed by a test as an edit changes it. */
  site: { wait: { mode: 'page' | 'card' } | undefined, manifest: Buffer | undefined }
}

/** A proxy in front of a dev server that answers `answer`, for a site that waits in the mode `page`, or as `how.wait` says: `null` is a site that does not wait. */
async function waiting (answer: Answer, how: { pages?: PageHook, wait?: { mode: 'page' | 'card' } | null } = {}): Promise<Waiting> {
  const dev = await fake(answer)
  const lines: string[] = []
  const { pages } = how
  const site: Waiting['site'] = { wait: how.wait === null ? undefined : how.wait ?? { mode: 'page' }, manifest: MANIFEST }
  const proxy = await startDevProxy({ upstream: new URL(`http://127.0.0.1:${String(dev.port)}`), port: 0, manifest: () => site.manifest, log: (line) => lines.push(line), wait: () => site.wait, ...(pages === undefined ? {} : { pages }) })
  later(proxy.close)
  return { port: proxy.port, proxy, lines, site }
}

/** The addresses of the scripts a page loads, in the order it loads them. */
const scripts = (text: string): string[] => readPage(text).elements.filter((element) => element.name === 'script' && element.attrs.has('src')).map((element) => element.attrs.get('src') as string)

/** The data attributes of the visitor page's second tag, as that script reads them. */
function gateData (text: string): Record<string, string> {
  const second = readPage(text).elements.find((element) => element.name === 'script' && (element.attrs.get('src') ?? '').endsWith('orivon-gate/gate.js'))
  return Object.fromEntries([...(second?.attrs ?? [])].filter(([name]) => name.startsWith('data-')).map(([name, value]) => [name.slice(5), value]))
}

/** The events of the stream at `path` through `port`: the next one each time `next` is called, or `undefined` when none comes in `ms`. */
async function events (port: number, path = WAIT_EVENTS, headers: Record<string, string> = {}): Promise<{ status: number, type: string | null, next: (ms?: number) => Promise<string | undefined> }> {
  const stop = new AbortController()
  const answer = await fetch(`http://127.0.0.1:${String(port)}${path}`, { signal: stop.signal, headers })
  later(async () => { stop.abort() })
  const reader = answer.body?.getReader()
  const decoder = new TextDecoder()
  let held = ''
  let reading: Promise<void> | undefined
  const read = async (): Promise<void> => {
    const got = await reader?.read()
    if (got !== undefined && !got.done) held += decoder.decode(got.value, { stream: true })
  }
  return {
    status: answer.status,
    type: answer.headers.get('content-type'),
    next: async (ms = 10_000) => {
      const deadline = Date.now() + ms
      while (!held.includes('\n\n')) {
        const left = deadline - Date.now()
        if (left <= 0) return undefined
        reading ??= read().finally(() => { reading = undefined })
        await Promise.race([reading, new Promise<void>((resolve) => { setTimeout(resolve, left) })])
      }
      const end = held.indexOf('\n\n')
      const event = held.slice(0, end)
      held = held.slice(end + 2)
      return event
    }
  }
}

describe('a page of a site that waits for its permissions, as the proxy sends it', () => {
  it('carries the link to the manifest, the script that reloads a waiting page and the two tags `build` writes, ahead of every script of the dev server and of the site', async () => {
    const { port, lines } = await waiting(serves(PAGE))
    const got = (await page(port, '/')).text()
    expect(scripts(got)).toEqual([WAIT_SCRIPT, 'orivon-gate/core.js', 'orivon-gate/gate.js', '/@dev/client', '/src/main.js'])
    expect(got).toContain(`<script src="${WAIT_SCRIPT}"></script>${visitorTags('', { mode: 'page', wait: true }, 'relative')}<script type="module" src="/@dev/client">`)
    expect(gateData(got)).toEqual({ wait: 'grant' })
    const link = got.indexOf('<link rel="orivon-manifest" href=".well-known/orivon.json">')
    expect(link).toBeGreaterThan(-1)
    expect(link, 'a page that is held reads nothing behind the tags: the link stands ahead of them').toBeLessThan(got.indexOf(WAIT_SCRIPT))
    expect(lines).toEqual([])
  })

  it('writes the addresses of the two tags from the folder of the page, at any depth', async () => {
    const { port } = await waiting(serves(PAGE))
    const got = (await page(port, '/notes/2026/')).text()
    expect(scripts(got).slice(0, 3)).toEqual([WAIT_SCRIPT, '../../orivon-gate/core.js', '../../orivon-gate/gate.js'])
    expect(got).toContain('<link rel="orivon-manifest" href="../../.well-known/orivon.json">')
  })

  it('is held by those tags in Orivon until the grant, runs once the tab has Node\'s process, and shows the visitor page in another browser: the gate\'s own scripts, as the proxy serves them, run on the page\'s own tag', async () => {
    const { port } = await waiting(serves(PAGE))
    const data = gateData((await page(port, '/')).text())
    const sources = { coreSource: (await ask(port, '/orivon-gate/core.js')).text(), gateSource: (await ask(port, '/orivon-gate/gate.js')).text() }
    const address = `http://127.0.0.1:${String(port)}/`
    vi.useFakeTimers()
    try {
      const before = loadPage({ address, data, inOrivon: true, ...sources })
      before.settle()
      expect(before.world.log.filter((entry) => entry === 'write'), 'the parser is held: no script behind the tags is reached').toHaveLength(1)
      expect(before.world.errors).toEqual([])
      expect(before.all().find((node) => node.getAttribute('class') === 'title')?.textContent).toBe(GATE_WORDS['waiting'])
      expect(before.controls()).toEqual([])
      expect(before.world.reloads).toBe(0)

      const granted = loadPage({ address, data, inOrivon: true, process: true, ...sources })
      granted.settle()
      expect(granted.host(), 'nothing is drawn and nothing is held once the tab has process').toBeUndefined()
      expect(granted.world.log).not.toContain('write')

      const visitor = loadPage({ address, data, ...sources })
      visitor.settle()
      expect(visitor.world.log).toContain('write')
      expect(visitor.all().find((node) => node.getAttribute('class') === 'title')?.textContent).toBe(GATE_WORDS['title'])
      expect(visitor.controls().map((control) => control.id), 'at a loopback address there is nothing to open: the address is copied').toEqual(['download', 'copy', 'continue'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('carries the mode of the project\'s gate, and neither its address nor its mount: the address a visitor is on is the one to open', async () => {
    const { port } = await waiting(serves(PAGE), { wait: { mode: 'card' } })
    const got = (await page(port, '/')).text()
    expect(gateData(got)).toEqual({ mode: 'card', wait: 'grant' })
    expect(got).toContain(visitorTags('', { mode: 'card', wait: true }, 'relative'))
  })

  it('places nothing first in <body>: the text for a visitor with no JavaScript is build\'s', async () => {
    const { port } = await waiting(serves(PAGE))
    expect((await page(port, '/')).text()).toContain('</head><body><script type="module" src="/src/main.js">')
  })

  it('keeps what the page hook places behind the two tags, as build keeps the boot of an Electron app behind them', async () => {
    const hook: PageHook = {
      change: (text, path) => {
        const held = fitPage(text, path, { form: 'relative', aheadOfCode: '<script src="/own/boot.js"></script>' })
        return { text: held.text, files: [{ path: 'own/boot.js', text: 'window.booted = true' }], findings: [] }
      }
    }
    const { port } = await waiting(serves(PAGE), { pages: hook })
    const got = (await page(port, '/')).text()
    expect(scripts(got)).toEqual([WAIT_SCRIPT, 'orivon-gate/core.js', 'orivon-gate/gate.js', '/own/boot.js', '/@dev/client', '/src/main.js'])
    expect((await ask(port, '/own/boot.js')).text()).toBe('window.booted = true')
  })

  it('is left as the dev server wrote it when it already loads the visitor page\'s script: nothing is placed twice, and nothing is said', async () => {
    const own = PAGE.replace('<script type="module" src="/@dev/client">', '<script src="orivon-gate/core.js"></script><script src="orivon-gate/gate.js"></script><script type="module" src="/@dev/client">')
    const { port, lines } = await waiting(serves(own))
    const got = (await page(port, '/')).text()
    expect(got).toBe(fitPage(own, 'index.html', { form: 'relative' }).text)
    expect(lines).toEqual([])
    expect((await ask(port, '/orivon-gate/gate.js')).text(), 'the files of a visitor page the site carries are the site\'s own').toBe(FROM_DEV)
  })

  it('says what placing the visitor page found, once, and nothing the proxy said of the page already', async () => {
    const policy = "script-src 'self'; style-src 'none'"
    const refusing = PAGE.replace('<title>t</title>', `<meta http-equiv="Content-Security-Policy" content="${policy}"><title>t</title>`).replace('<body>', '<body><a href="javascript:void 0">x</a>')
    const { port, lines } = await waiting(serves(refusing))
    await page(port, '/')
    expect(lines).toEqual([
      words.findingLine({ level: 'warning', file: '/', what: words.pageJavascriptAddress(1, 'a', 'href') }),
      words.findingLine({ level: 'warning', file: '/', what: words.pageMetaPolicyVisitor(1, ['style-src'], ['unstyled']) })
    ])
  })
})

describe('a site that does not wait, behind the proxy', () => {
  it('gets each page as the proxy fitted it, with no tag of the visitor page, and none of the visitor page\'s files', async () => {
    const { port } = await waiting(serves(PAGE), { wait: null })
    const got = (await page(port, '/')).text()
    expect(got).toBe(fitPage(PAGE, 'index.html', { form: 'relative' }).text)
    expect(got).not.toContain('orivon-gate')
    for (const name of VISITOR_FILES) expect((await ask(port, `/orivon-gate/${name}`)).text(), name).toBe(FROM_DEV)
    expect((await ask(port, WAIT_SCRIPT)).text()).toBe(FROM_DEV)
  })

  it('waits from the next page on once it is said to wait, and stops at the next page once it is said not to: the answer is read at every page', async () => {
    const { port, site } = await waiting(serves(PAGE), { wait: null })
    expect(scripts((await page(port, '/')).text())).toEqual(['/@dev/client', '/src/main.js'])
    site.wait = { mode: 'page' }
    expect(scripts((await page(port, '/')).text()).slice(0, 3)).toEqual([WAIT_SCRIPT, 'orivon-gate/core.js', 'orivon-gate/gate.js'])
    site.wait = undefined
    expect(scripts((await page(port, '/')).text())).toEqual(['/@dev/client', '/src/main.js'])
  })

  it('is what a proxy that is told nothing of waiting serves', async () => {
    const dev = await fake(serves(PAGE))
    const proxy = await startDevProxy({ upstream: new URL(`http://127.0.0.1:${String(dev.port)}`), port: 0, manifest: () => MANIFEST })
    later(proxy.close)
    expect((await page(proxy.port, '/')).text()).toBe(fitPage(PAGE, 'index.html', { form: 'relative' }).text)
    expect((await ask(proxy.port, WAIT_EVENTS)).text()).toBe(FROM_DEV)
    expect(() => { proxy.reread() }).not.toThrow()
  })
})

describe('what the proxy answers for a page that waits', () => {
  it('the seven files of the visitor page, byte for byte, each with its type, once a page carries the tags', async () => {
    const { port } = await waiting(serves(PAGE))
    expect((await ask(port, '/orivon-gate/core.js')).text(), 'no page carries the tags yet: the dev server answers').toBe(FROM_DEV)
    await page(port, '/')
    const types: Record<string, string> = { 'core.js': 'text/javascript; charset=utf-8', 'gate.js': 'text/javascript; charset=utf-8', 'gate.css': 'text/css; charset=utf-8', 'orivon-mark.png': 'image/png', 'noscript.html': 'text/html; charset=utf-8', 'default-icon.svg': 'image/svg+xml', 'default-background.svg': 'image/svg+xml' }
    for (const name of VISITOR_FILES) {
      const got = await ask(port, `/orivon-gate/${name}`)
      expect([name, got.status, got.headers['content-type'], got.headers['cache-control']]).toEqual([name, 200, types[name], 'no-store'])
      expect(got.body.equals(visitorBytes(name)), name).toBe(true)
    }
    const head = await ask(port, '/orivon-gate/orivon-mark.png', { method: 'HEAD' })
    expect([head.status, head.headers['content-length'], head.body.length]).toEqual([200, String(visitorBytes('orivon-mark.png').length), 0])
    expect((await ask(port, '/orivon-gate/other.js')).text(), 'no other name of that folder is the proxy\'s').toBe(FROM_DEV)
    expect((await ask(port, '/orivon-gate/core.js', { method: 'POST' })).text()).toBe(FROM_DEV)
  })

  it('the script that reloads a waiting page: the one a page `start` serves reloads by, at an address whose stream is the wait\'s own', async () => {
    const { port } = await waiting(serves(PAGE))
    await page(port, '/')
    const script = await ask(port, WAIT_SCRIPT)
    expect([script.status, script.headers['content-type']]).toEqual([200, 'text/javascript; charset=utf-8'])
    expect(script.text()).toBe(RELOAD_CODE)
    expect(new URL('events', `http://127.0.0.1${WAIT_SCRIPT}`).pathname).toBe(WAIT_EVENTS)
  })

  it('a stream that names what the site asks for, and names something else when the project was read again and the manifest or the wait changed, and only then', async () => {
    const { port, proxy, site } = await waiting(serves(PAGE))
    const stream = await events(port)
    expect([stream.status, stream.type]).toEqual([200, 'text/event-stream'])
    const first = await stream.next()
    expect(first).toMatch(/^data: \S+$/)

    proxy.reread()
    expect(await stream.next(300), 'the project was read again and nothing the site asks for changed').toBeUndefined()

    site.manifest = Buffer.from(MANIFEST.toString('utf8').replace('"entry"', '"capabilities":{"fs":{}},"entry"'))
    expect(await stream.next(300), 'nothing is said until the project is read again').toBeUndefined()
    proxy.reread()
    const second = await stream.next()
    expect(second).toMatch(/^data: \S+$/)
    expect(second).not.toBe(first)

    site.wait = undefined
    proxy.reread()
    const third = await stream.next()
    expect(third).toMatch(/^data: \S+$/)
    expect(third).not.toBe(second)

    site.manifest = undefined
    proxy.reread()
    expect(await stream.next(), 'a manifest that cannot be read is a change too').not.toBe(third)
  })

  it('no stream to a page of another site, which the dev server answers as any address, and a HEAD of it holds no connection', async () => {
    const asked: string[] = []
    const { port } = await waiting((req, res) => { asked.push(req.url ?? ''); res.writeHead(404, { 'content-type': 'text/plain' }).end('none') })
    const opened = await ask(port, WAIT_EVENTS, { headers: { ...DOCUMENT, 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate' } })
    expect(opened.status).toBe(404)
    expect(asked).toEqual([WAIT_EVENTS])
    const head = await ask(port, WAIT_EVENTS, { method: 'HEAD' })
    expect([head.status, head.headers['content-type'], head.body.length]).toEqual([200, 'text/event-stream', 0])
  })
})
