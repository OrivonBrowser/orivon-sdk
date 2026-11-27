// What bounds the lines a run of the proxy prints, and who can change them. A path a request chose is on no line decoded or uncut, a kind of
// line is printed for so many different values and then once more to say that no more are, the page of another site that started a request
// changes nothing on the terminal, and what the browser says is the developer's own asks is counted apart from everything else.
import { createServer as createNet } from 'node:net'
import type { Socket } from 'node:net'
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { startDevProxy } from '../src/dev/proxy.ts'
import { MOST_LINES_OF_A_KIND, MOST_NEAR_PAGES, MOST_PAGES, MOST_UNREACHED, fileNamesShown } from '../src/dev/proxy-log.ts'
import { hint, warning } from '../src/findings.ts'
import * as words from '../src/words.ts'
import { ask, DOCUMENT, fake, front, later, open, unusedPort } from './dev-proxy-support.ts'
import type { Answer } from './dev-proxy-support.ts'

const HTML = { 'content-type': 'text/html; charset=utf-8' }
const IMPORT_MAP = '<!doctype html><html><head><script type="importmap">{"imports":{}}</script></head><body></body></html>'
const HANDLER = '<!doctype html><html><head><title>t</title></head><body><button onclick="go()">x</button></body></html>'
const FINDING = words.pageImportMap(1)
const says = (text: string): Answer => (_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }).end(text) }
const asking = (site: string | undefined, extra: Record<string, string> = {}): Record<string, string> =>
  ({ ...DOCUMENT, ...(site === undefined ? {} : { 'sec-fetch-site': site, 'sec-fetch-mode': 'navigate' }), ...extra })

/** The path of a file as a request writes it: each folder and the name escaped. */
const written = (path: string): string => path.split('/').map(encodeURIComponent).join('/')

describe('the file a page\'s handlers were moved into, as a line names it', () => {
  const SENTENCE = 'Open http://127.0.0.1:4781 in Orivon and answer its question once. Ctrl+C stops both.'

  it('is shown escaped as the request wrote the path, not decoded', async () => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(HANDLER) })
    await ask(proxy.port, '/a%20b/', { headers: DOCUMENT })
    const file = fitPage(HANDLER, 'a b/index.html', { form: 'relative' }).files[0]?.path as string
    expect(file).toMatch(/^a b\/index\.handlers\.[0-9a-f]{12}\.js$/)
    expect(lines).toEqual([words.findingLine(hint('/a%20b/', words.pageHandlersMoved(1, written(file))))])
  })

  it('is cut as a request is cut, so a path of 2,400 spaces, a sentence and 2,400 spaces gives one short line the sentence is not in', async () => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(HANDLER) })
    const pad = '%20'.repeat(2400)
    const sentence = encodeURIComponent(SENTENCE).replace(/%3A/g, ':').replace(/%2F/g, '/')
    for (const headers of [DOCUMENT, asking('same-site'), asking('none')]) {
      lines.length = 0
      await ask(proxy.port, `/${String(Math.random())}/${pad}${sentence}${pad}/`, { headers })
      expect(lines).toHaveLength(1)
      expect(lines[0]?.length).toBeLessThan(700)
      expect(lines[0]).not.toContain(SENTENCE)
      expect(lines[0]).not.toMatch(/ {3}/)
      expect(lines[0]).toMatch(/moved into .{1,100}\.\.\.\(\d+ chars\), which attaches/)
    }
  })

  it('is the only name of a request in what a page\'s findings say: every kind of finding, for a path that holds a sentence, shows it by the escaped file name or not at all', () => {
    const path = `${SENTENCE}/index.html`
    const page = [
      '<!doctype html><html><head><title>t</title>',
      '<meta http-equiv="content-security-policy" content="script-src https://cdn.example">',
      '<script type="importmap">{"imports":{}}</script><script type="speculationrules">{}</script>',
      '<script>const a = document.currentScript; const b = import.meta.url</script>',
      '</head><body><a href="javascript:void(0)" onclick="go()">x</a><button onclick="stop()">y</button>',
      '<script>never closed'
    ].join('\n')
    const fitted = fitPage(page, path, { form: 'relative' })
    const kinds = new Set(fitted.findings.map((finding) => finding.what.replace(/\d+/g, 'N').slice(0, 24)))
    expect(kinds.size).toBeGreaterThanOrEqual(7)
    const seen = fitted.findings.map((finding) => fileNamesShown(finding, fitted.files))
    for (const [index, finding] of seen.entries()) {
      expect(finding.what, finding.what).not.toContain(SENTENCE)
      expect(finding.what, finding.what).not.toMatch(/Ctrl\+C/)
      const before = fitted.findings[index]
      if (!(before?.what ?? '').includes(' moved into ')) expect(finding).toEqual(before)
    }
    const moved = seen.find((finding) => finding.what.includes(' moved into '))
    const file = fitted.files.find((one) => /\.handlers\./.test(one.path))?.path as string
    expect(moved?.what).toBe(words.pageHandlersMoved(2, words.requestTarget(written(file))))
  })
})

describe('the refusals of one kind', () => {
  const host = (n: number, port: number): string => `n${String(n)}-open-127-0-0-1-4781-in-orivon.127.0.0.1.nip.io:${String(port)}`

  it.each(['host', 'origin', 'mode'] as const)(`are printed for ${String(MOST_LINES_OF_A_KIND)} different values and then one line says that no more are, while each is still refused (%s)`, async (kind) => {
    const { proxy, lines, dev } = await front(says('the dev server'))
    const refuse = async (n: number): Promise<number> => {
      if (kind === 'host') return (await ask(proxy.port, '/', { headers: { host: host(n, proxy.port), ...DOCUMENT } })).status
      if (kind === 'mode') return (await ask(proxy.port, '/', { headers: { ...asking('cross-site'), 'sec-fetch-mode': `mode-${String(n)}` } })).status
      return (await open(proxy.port, '/', { Origin: `https://n${String(n)}.evil.example` }) as { status: number }).status
    }
    const statuses: number[] = []
    for (let n = 0; n < MOST_LINES_OF_A_KIND * 3; n += 1) statuses.push(await refuse(n))
    expect(new Set(statuses)).toEqual(new Set([403]))
    expect(lines).toHaveLength(MOST_LINES_OF_A_KIND + 1)
    expect(lines.at(-1)).toBe(words.devProxyKindCapped(kind, MOST_LINES_OF_A_KIND))
    expect(lines.slice(0, -1).every((line) => line.startsWith('refused a '))).toBe(true)
    await refuse(0)
    await refuse(MOST_LINES_OF_A_KIND * 5)
    expect(lines).toHaveLength(MOST_LINES_OF_A_KIND + 1)
    expect(dev.seen).toEqual([])
  })

  it('are bounded each on its own: a kind that has said its last line leaves the others their places', async () => {
    const { proxy, lines } = await front(says('the dev server'))
    for (let n = 0; n < MOST_LINES_OF_A_KIND + 5; n += 1) await ask(proxy.port, '/', { headers: { host: host(n, proxy.port), ...DOCUMENT } })
    const before = lines.length
    await open(proxy.port, '/', { Origin: 'https://one.evil.example' })
    await ask(proxy.port, '/', { headers: { ...asking('cross-site'), 'sec-fetch-mode': 'no-cors' } })
    expect(lines.slice(before)).toEqual([words.devProxyForeignOrigin('https://one.evil.example'), words.devProxyCrossSite('no-cors')])
  })
})

describe('a request that a page of another site started, and fails on its way to the dev server', () => {
  /** A proxy in front of a dev server that is not there. */
  async function down (): Promise<{ proxy: Awaited<ReturnType<typeof startDevProxy>>, lines: string[], port: number, label: string }> {
    const port = await unusedPort()
    const lines: string[] = []
    const proxy = await startDevProxy({ upstream: new URL(`http://127.0.0.1:${String(port)}`), port: 0, manifest: () => undefined, log: (line) => lines.push(line) })
    later(proxy.close)
    return { proxy, lines, port, label: `127.0.0.1:${String(port)}` }
  }

  it('prints no line and leaves what the proxy holds of the dev server as it was: the developer\'s own next request says it, when it is really down', async () => {
    const { proxy, lines, port, label } = await down()
    expect((await ask(proxy.port, '/', { headers: asking('cross-site') })).status).toBe(502)
    expect(lines).toEqual([])
    expect((await ask(proxy.port, '/', { headers: asking('none') })).status).toBe(502)
    expect(lines).toEqual([words.devProxyUnreached(label, 'ECONNREFUSED')])
    expect((await ask(proxy.port, '/', { headers: asking('cross-site') })).status).toBe(502)
    expect(lines).toHaveLength(1)
    await fake(says('back'), { port })
    expect((await ask(proxy.port, '/', { headers: asking('cross-site') })).text()).toBe('back')
    expect(lines).toHaveLength(1)
    expect((await ask(proxy.port, '/', { headers: asking('same-origin') })).text()).toBe('back')
    expect(lines).toEqual([words.devProxyUnreached(label, 'ECONNREFUSED'), words.devProxyAnswers(label)])
  })

  it('prints no line for a WebSocket that names it either', async () => {
    const { proxy, lines } = await down()
    expect(((await open(proxy.port, '/', { 'sec-fetch-site': 'cross-site' })) as { status: number }).status).toBe(502)
    expect(lines).toEqual([])
    expect(((await open(proxy.port, '/', {})) as { status: number }).status).toBe(502)
    expect(lines).toHaveLength(1)
  })

  it('prints nothing for a form it posts with a large body to a route the dev server answers at once without reading it: no "did not answer" and no "answers again" each round', async () => {
    const { proxy, lines, dev } = await front((req, res) => {
      if (req.method === 'POST') res.writeHead(413, { 'content-type': 'text/plain', connection: 'close' }).end('too large')
      else res.writeHead(200, { 'content-type': 'text/plain' }).end('ok')
    })
    const body = Buffer.alloc(32 * 1024 * 1024, 0x61)
    const form = { ...asking('cross-site'), 'content-type': 'application/x-www-form-urlencoded' }
    for (let round = 0; round < 3; round += 1) {
      await ask(proxy.port, '/api/upload', { method: 'POST', headers: form, body }).catch(() => undefined)
      await ask(proxy.port, '/', { headers: DOCUMENT })
    }
    expect(dev.seen.filter((one) => one.method === 'POST')).toHaveLength(3)
    expect(lines).toEqual([])
  })
})

describe('the lines that say whether the dev server answers', () => {
  it(`are the dev server's stops and returns as the developer's requests find them, ${String(MOST_UNREACHED)} of each at most, and then one line says that no more are`, async () => {
    const port = await unusedPort()
    const lines: string[] = []
    const proxy = await startDevProxy({ upstream: new URL(`http://127.0.0.1:${String(port)}`), port: 0, manifest: () => undefined, log: (line) => lines.push(line) })
    later(proxy.close)
    const label = `127.0.0.1:${String(port)}`
    for (let round = 0; round < MOST_UNREACHED + 5; round += 1) {
      await ask(proxy.port, '/', { headers: asking('none') })
      const dev = await fake(says('up'), { port })
      await ask(proxy.port, '/', { headers: asking('none') })
      await dev.close()
    }
    expect(lines).toHaveLength(MOST_UNREACHED * 2 + 1)
    expect(lines.slice(0, 2)).toEqual([words.devProxyUnreached(label, 'ECONNREFUSED'), words.devProxyAnswers(label)])
    expect(lines.at(-1)).toBe(words.devProxyReachCapped(label, MOST_UNREACHED))
  })
})

describe('the answers the proxy cannot write', () => {
  it('are said for each status and code, ten different ones at most, and then one line says that no more are', async () => {
    const sockets: Socket[] = []
    const raw = createNet((socket) => {
      sockets.push(socket)
      let text = ''
      socket.on('data', (chunk) => {
        text += chunk.toString('latin1')
        if (!text.includes('\r\n\r\n')) return
        const status = 200 + Number((text.split(' ')[1] ?? '/0').slice(1))
        text = ''
        socket.end(`HTTP/1.1 ${String(status)} \u0001OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`)
      })
      socket.on('error', () => undefined)
    })
    await new Promise<void>((done) => { raw.listen(0, '127.0.0.1', done) })
    later(async () => {
      for (const socket of sockets) socket.destroy()
      await new Promise<void>((done) => { raw.close(() => { done() }) })
    })
    const lines: string[] = []
    const proxy = await startDevProxy({ upstream: new URL(`http://127.0.0.1:${String((raw.address() as { port: number }).port)}`), port: 0, manifest: () => undefined, log: (line) => lines.push(line) })
    later(proxy.close)
    for (let n = 0; n < MOST_LINES_OF_A_KIND + 4; n += 1) expect((await ask(proxy.port, `/${String(n)}`, { headers: asking('none') })).status).toBe(502)
    expect(lines.filter((line) => line.startsWith('the dev server at') && line.includes('could not write'))).toHaveLength(MOST_LINES_OF_A_KIND)
    expect(lines.at(-1)).toBe(words.devProxyKindCapped('unwritable', MOST_LINES_OF_A_KIND))
  })
})

describe('the findings of the developer\'s own pages and of every other request that is not another site\'s', () => {
  const serving = (): Promise<Awaited<ReturnType<typeof front>>> => front((req, res) => { res.writeHead(200, HTML).end(IMPORT_MAP) })
  const named = (lines: string[], path: string): boolean => lines.includes(words.findingLine(warning(path, FINDING)))

  it.each([['none'], ['same-origin']])('count the pages the browser says are its own (Sec-Fetch-Site: %s), with places of their own, and a line says when they are spent', async (site) => {
    const { proxy, lines } = await serving()
    for (let n = 0; n < MOST_PAGES + 10; n += 1) await ask(proxy.port, `/own-${String(n)}`, { headers: asking(site) })
    expect(lines).toHaveLength(MOST_PAGES + 1)
    expect(lines.at(-1)).toBe(words.devProxyFindingsCapped(MOST_PAGES))
  })

  it.each([['same-site'], [undefined]])('count the pages of a neighbour (Sec-Fetch-Site: %s) apart, with places of their own, and a line of its own says when they are spent', async (site) => {
    const { proxy, lines } = await serving()
    for (let n = 0; n < MOST_NEAR_PAGES + 30; n += 1) await ask(proxy.port, `/near-${String(n)}`, { headers: asking(site) })
    expect(MOST_NEAR_PAGES).toBeLessThan(MOST_PAGES)
    expect(lines).toHaveLength(MOST_NEAR_PAGES + 1)
    expect(lines.at(-1)).toBe(words.devProxyNearFindingsCapped(MOST_NEAR_PAGES))
  })

  it('keep the developer\'s page its place after fifty others\' pages of the same site: it is named once, with the places spent by the neighbour untouched', async () => {
    const { proxy, lines } = await serving()
    for (let n = 0; n < MOST_PAGES; n += 1) await ask(proxy.port, `/same-site-${String(n)}`, { headers: asking('same-site', { 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'iframe' }) })
    expect(named(lines, '/same-site-0')).toBe(true)
    expect(named(lines, '/same-site-49')).toBe(false)
    await ask(proxy.port, '/the-developers-page', { headers: asking('none') })
    await ask(proxy.port, '/the-developers-page', { headers: asking('none') })
    expect(named(lines, '/the-developers-page')).toBe(true)
    expect(lines.filter((line) => line.includes('the-developers-page'))).toHaveLength(1)
  })

  it('leave a neighbour its places after the developer\'s own are spent', async () => {
    const { proxy, lines } = await serving()
    for (let n = 0; n < MOST_PAGES + 5; n += 1) await ask(proxy.port, `/own-${String(n)}`, { headers: asking('same-origin') })
    await ask(proxy.port, '/a-neighbour', { headers: asking('same-site') })
    expect(named(lines, '/a-neighbour')).toBe(true)
    await ask(proxy.port, '/no-metadata', { headers: DOCUMENT })
    expect(named(lines, '/no-metadata')).toBe(true)
  })

  it('say a finding once whoever asked first: a page a neighbour asked for is not told again to the developer', async () => {
    const { proxy, lines } = await serving()
    await ask(proxy.port, '/shared', { headers: asking('same-site') })
    await ask(proxy.port, '/shared', { headers: asking('none') })
    expect(lines.filter((line) => line.includes('/shared'))).toHaveLength(1)
  })

  it('print nothing for another site\'s page, whatever the others have spent', async () => {
    const { proxy, lines } = await serving()
    await ask(proxy.port, '/foreign', { headers: asking('cross-site') })
    await ask(proxy.port, '/foreign', { headers: asking('same-origin, cross-site') })
    expect(lines).toEqual([])
  })
})
