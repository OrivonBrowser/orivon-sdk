// What bounds the lines a run of the proxy prints, and who can change them. A path a request chose is on no line decoded or uncut, a kind of
// line is printed for so many different values and then once more to say that no more are, a page prints so many findings and then one line that
// counts the rest, no line is printed twice, the page of another site that started a request changes nothing on the terminal, and what the
// browser says is the developer's own asks (its pages, its stops of the dev server) is counted apart from everything else.
import { createServer as createNet } from 'node:net'
import type { Socket } from 'node:net'
import { describe, expect, it } from 'vitest'
import { markerOf } from '../src/bundle/page-handlers.ts'
import { fitPage } from '../src/bundle/page.ts'
import { startDevProxy } from '../src/dev/proxy.ts'
import { MOST_FINDINGS_OF_A_PAGE, MOST_LINES_OF_A_KIND, MOST_NEAR_PAGES, MOST_PAGES, MOST_UNREACHED, boundedLines, fileNamesShown, pageFindings } from '../src/dev/proxy-log.ts'
import type { Finding } from '../src/findings.ts'
import { hint, warning } from '../src/findings.ts'
import * as words from '../src/words.ts'
import { ask, DOCUMENT, fake, front, later, open, unusedPort } from './dev-proxy-support.ts'
import type { Answer } from './dev-proxy-support.ts'

const HTML = { 'content-type': 'text/html; charset=utf-8' }
const IMPORT_MAP = '<!doctype html><html><head><script type="importmap">{"imports":{}}</script></head><body></body></html>'
/** A page whose handler is the window's: the early file, one file and one line. */
const HANDLER = '<!doctype html><html><head><title>t</title></head><body onload="go()">x</body></html>'
/** A page whose handler is an element's, and one that has the window's too: each has the one early file and says one line, which counts the attributes moved. */
const EARLY = '<!doctype html><html><head><title>t</title></head><body><img src="a.png" onerror="go()"></body></html>'
const BOTH = '<!doctype html><html><head><title>t</title></head><body onload="go()"><img src="a.png" onerror="go()"></body></html>'
const FINDING = words.pageImportMap(1)
/** A page with `count` `javascript:` links, one to a line: a finding for each, with its line number. */
const linksPage = (count: number): string =>
  `<!doctype html><html><head><title>t</title></head><body>\n${Array.from({ length: count }, (_, at) => `<a href="javascript:void(${String(at)})">${String(at)}</a>`).join('\n')}\n</body></html>`
const says = (text: string): Answer => (_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }).end(text) }
const asking = (site: string | undefined, extra: Record<string, string> = {}): Record<string, string> =>
  ({ ...DOCUMENT, ...(site === undefined ? {} : { 'sec-fetch-site': site, 'sec-fetch-mode': 'navigate' }), ...extra })

/** The path of a file as a request writes it: each folder and the name escaped. */
const written = (path: string): string => path.split('/').map(encodeURIComponent).join('/')

// A line that says the early file is short when it is the hint's own words and two names cut as a request is cut (a path to 120 characters, a file to 100, each
// with its count): the 4,800 spaces and the sentence of the path it was asked with would make it thousands longer.
const SHORT_MOVED = words.pageEarlyMoved(1, '').length + 300

describe('the file a page\'s handlers were moved into, as a line names it', () => {
  const SENTENCE = 'Open http://127.0.0.1:4781 in Orivon and answer its question once. Ctrl+C stops both.'

  it('is shown escaped as the request wrote the path, not decoded', async () => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(HANDLER) })
    await ask(proxy.port, '/a%20b/', { headers: DOCUMENT })
    const file = fitPage(HANDLER, 'a b/index.html', { form: 'relative' }).files[0]?.path as string
    expect(file).toMatch(/^a b\/index\.early\.[0-9a-f]{12}\.js$/)
    expect(lines).toEqual([words.findingLine(hint('/a%20b/', words.pageEarlyMoved(1, written(file))))])
  })

  it('is shown the same for a page that holds an element\'s handler, and for one that holds the window\'s too: one file and one line, which counts the attributes', async () => {
    for (const [html, count] of [[EARLY, 1], [BOTH, 2]] as const) {
      const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(html) })
      await ask(proxy.port, '/a%20b/', { headers: DOCUMENT })
      const files = fitPage(html, 'a b/index.html', { form: 'relative' }).files.map((one) => one.path)
      expect(files).toHaveLength(1)
      expect(lines).toEqual([words.findingLine(hint('/a%20b/', words.pageEarlyMoved(count, written(files[0] as string))))])
    }
  })

  it('is cut as a request is cut, so a path of 2,400 spaces, a sentence and 2,400 spaces gives one short line, and the sentence is not in it', async () => {
    const pad = '%20'.repeat(2400)
    const sentence = encodeURIComponent(SENTENCE).replace(/%3A/g, ':').replace(/%2F/g, '/')
    for (const [html, count] of [[HANDLER, 1], [EARLY, 1], [BOTH, 1]] as const) {
      const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(html) })
      for (const headers of [DOCUMENT, asking('same-site'), asking('none')]) {
        lines.length = 0
        await ask(proxy.port, `/${String(Math.random())}/${pad}${sentence}${pad}/`, { headers })
        expect(lines).toHaveLength(count)
        for (const line of lines) {
          expect(line.length).toBeLessThan(SHORT_MOVED)
          expect(line).not.toContain(SENTENCE)
          expect(line).not.toMatch(/ {3}/)
          expect(line).toMatch(/moved into .{1,100}\.\.\.\(\d+ chars\), which sets/)
        }
      }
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
    const file = fitted.files.find((one) => /\.early\./.test(one.path))?.path as string
    expect(moved?.what).toBe(words.pageEarlyMoved(2, words.requestTarget(written(file))))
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
  /** A proxy in front of a dev server that is not there, and the label its lines name it by. */
  async function down (): Promise<{ proxy: Awaited<ReturnType<typeof startDevProxy>>, lines: string[], port: number, label: string }> {
    const port = await unusedPort()
    const lines: string[] = []
    const proxy = await startDevProxy({ upstream: new URL(`http://127.0.0.1:${String(port)}`), port: 0, manifest: () => undefined, log: (line) => lines.push(line) })
    later(proxy.close)
    return { proxy, lines, port, label: `127.0.0.1:${String(port)}` }
  }

  it(`are the dev server's stops and returns as the developer's requests find them, ${String(MOST_UNREACHED)} of each at most, and then one line says that no more are`, async () => {
    const { proxy, lines, port, label } = await down()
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

  it.each([['same-site'], [undefined]])('are counted apart for a neighbour (Sec-Fetch-Site: %s): the places it spends leave the developer\'s own, and its stops are said under a bound of their own', async (site) => {
    const { proxy, lines, port, label } = await down()
    for (let round = 0; round < MOST_UNREACHED + 5; round += 1) {
      await ask(proxy.port, '/', { headers: asking(site) })
      const dev = await fake(says('up'), { port })
      await ask(proxy.port, '/', { headers: asking(site) })
      await dev.close()
    }
    expect(lines).toHaveLength(MOST_UNREACHED * 2 + 1)
    expect(lines.at(-1)).toBe(words.devProxyNearReachCapped(label, MOST_UNREACHED))
    const spent = lines.length
    expect((await ask(proxy.port, '/', { headers: asking('none') })).status).toBe(502)
    expect(lines.slice(spent)).toEqual([words.devProxyUnreached(label, 'ECONNREFUSED')])
    const dev = await fake(says('up'), { port })
    await ask(proxy.port, '/', { headers: asking('none') })
    expect(lines.slice(spent)).toEqual([words.devProxyUnreached(label, 'ECONNREFUSED'), words.devProxyAnswers(label)])
    await dev.close()
    for (let round = 0; round < MOST_UNREACHED + 5; round += 1) {
      await ask(proxy.port, '/', { headers: asking('same-origin') })
      const again = await fake(says('up'), { port })
      await ask(proxy.port, '/', { headers: asking('same-origin') })
      await again.close()
    }
    expect(lines.filter((line) => line === words.devProxyNearReachCapped(label, MOST_UNREACHED))).toHaveLength(1)
    expect(lines.filter((line) => line === words.devProxyReachCapped(label, MOST_UNREACHED))).toHaveLength(1)
  })

  it('are told to the developer whoever found the dev server down first: a neighbour that did does not make the developer\'s own stop a silent one', async () => {
    const { proxy, lines, port, label } = await down()
    await ask(proxy.port, '/', { headers: asking('same-site') })
    await ask(proxy.port, '/', { headers: asking('none') })
    expect(lines).toEqual([words.devProxyUnreached(label, 'ECONNREFUSED'), words.devProxyUnreached(label, 'ECONNREFUSED')])
    const dev = await fake(says('up'), { port })
    await ask(proxy.port, '/', { headers: asking('none') })
    expect(lines.at(-1)).toBe(words.devProxyAnswers(label))
    await dev.close()
  })

  it('are told of a WebSocket the same way: a neighbour\'s stops are not the developer\'s', async () => {
    const { proxy, lines, port, label } = await down()
    for (let at = 0; at < MOST_UNREACHED + 5; at += 1) {
      await open(proxy.port, '/', { 'sec-fetch-site': 'same-site' })
      const dev = await fake(says('up'), { port })
      await ask(proxy.port, '/', { headers: asking('same-site') })
      await dev.close()
    }
    const spent = lines.length
    expect(((await open(proxy.port, '/', { 'sec-fetch-site': 'none' })) as { status: number }).status).toBe(502)
    expect(lines.slice(spent)).toEqual([words.devProxyUnreached(label, 'ECONNREFUSED')])
  })
})

describe('the connections to the dev server that closed while a body was sent', () => {
  it('are a kind of line like the others: ten different codes are said, then one line says that no more are, and a code said already is not said again', () => {
    const lines: string[] = []
    const say = boundedLines((line) => lines.push(line))
    for (let at = 0; at < MOST_LINES_OF_A_KIND * 2; at += 1) say('closed', `E${String(at)}`, words.devProxyClosedWhileSending('127.0.0.1:1', `E${String(at)}`))
    say('closed', 'E0', words.devProxyClosedWhileSending('127.0.0.1:1', 'E0'))
    expect(lines).toHaveLength(MOST_LINES_OF_A_KIND + 1)
    expect(lines.at(-1)).toBe(words.devProxyKindCapped('closed', MOST_LINES_OF_A_KIND))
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

describe('the findings of one page', () => {
  /** Findings of `page`, `count` of them, each with words of its own. */
  const findingsOf = (page: string, count: number): Finding[] => Array.from({ length: count }, (_, at) => warning(page, `line ${String(at + 1)}: a finding of ${page}`))
  const lineOf = (page: string, at: number): string => words.findingLine(warning(page, `line ${String(at + 1)}: a finding of ${page}`))

  it(`are printed ${String(MOST_FINDINGS_OF_A_PAGE)} lines to a page, then one line says how many more there are`, () => {
    const lines: string[] = []
    pageFindings((line) => lines.push(line))(findingsOf('/p', 120), '/p', 'own')
    expect(lines).toHaveLength(MOST_FINDINGS_OF_A_PAGE + 1)
    expect(lines.slice(0, MOST_FINDINGS_OF_A_PAGE)).toEqual(Array.from({ length: MOST_FINDINGS_OF_A_PAGE }, (_, at) => lineOf('/p', at)))
    expect(lines.at(-1)).toBe(words.devProxyPageFindingsCapped('/p', MOST_FINDINGS_OF_A_PAGE, 120 - MOST_FINDINGS_OF_A_PAGE))
  })

  it('say nothing of a page that has no more than that, and no cap line', () => {
    const lines: string[] = []
    pageFindings((line) => lines.push(line))(findingsOf('/p', MOST_FINDINGS_OF_A_PAGE), '/p', 'own')
    expect(lines).toEqual(Array.from({ length: MOST_FINDINGS_OF_A_PAGE }, (_, at) => lineOf('/p', at)))
  })

  it('are never said again: the same page read again, or a later page that has the same findings under its own path, prints each line the first time only', () => {
    const lines: string[] = []
    const say = pageFindings((line) => lines.push(line))
    say(findingsOf('/p', 120), '/p', 'own')
    const first = lines.length
    for (let again = 0; again < 3; again += 1) say(findingsOf('/p', 120), '/p', 'own')
    say(findingsOf('/p', 130), '/p', 'near')
    say(findingsOf('/p', 120), '/p', 'near')
    expect(lines).toHaveLength(first)
    expect(new Set(lines).size).toBe(lines.length)
  })

  it('are said once in a run for pages whose paths differ only after the cut a line shows: three such pages of 21 findings print the same 20 lines and the same cap line once between them', async () => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(linksPage(MOST_FINDINGS_OF_A_PAGE + 1)) })
    const path = (tail: string): string => `/page-${'a'.repeat(300)}${tail}`
    expect(words.requestTarget(path('1'))).toBe(words.requestTarget(path('2')))
    for (const tail of ['1', '2', '3']) await ask(proxy.port, path(tail), { headers: DOCUMENT })
    expect(new Set(lines).size).toBe(lines.length)
    expect(lines).toHaveLength(MOST_FINDINGS_OF_A_PAGE + 1)
    expect(lines.at(-1)).toBe(words.devProxyPageFindingsCapped(words.requestTarget(path('1')), MOST_FINDINGS_OF_A_PAGE, 1))
    expect(lines.slice(0, MOST_FINDINGS_OF_A_PAGE).every((line) => line.startsWith(`warning ${words.requestTarget(path('1'))}: line `))).toBe(true)
  })

  it('are kept by the text of the line when two pages are shown by one name: a line the first page said is not said for the second, which has its own twenty and says the lines the first did not', () => {
    const lines: string[] = []
    const say = pageFindings((line) => lines.push(line))
    const shown = '/page-...(307 chars)'
    const range = (file: string, from: number, to: number): Finding[] => Array.from({ length: to - from + 1 }, (_, at) => warning(file, `line ${String(from + at)}: a finding`))
    const lineAt = (at: number): string => words.findingLine(warning(shown, `line ${String(at)}: a finding`))
    say(range('/page-1', 1, 12), shown, 'own')
    say(range('/page-2', 7, 18), shown, 'own')
    expect(lines).toEqual(Array.from({ length: 18 }, (_, at) => lineAt(at + 1)))
    say(range('/page-2', 7, 40), shown, 'near')
    expect(lines).toEqual([...Array.from({ length: 26 }, (_, at) => lineAt(at + 1)), words.devProxyPageFindingsCapped(shown, MOST_FINDINGS_OF_A_PAGE, 14)])
    say(range('/page-1', 1, 40), shown, 'own')
    expect(lines.slice(27)).toEqual([words.devProxyPageFindingsCapped(shown, MOST_FINDINGS_OF_A_PAGE, 20)])
    expect(new Set(lines).size).toBe(lines.length)
  })

  it('count the lines of a page that has said its last and still has more to say, in no line of their own: the cap line is said once for a page', () => {
    const lines: string[] = []
    const say = pageFindings((line) => lines.push(line))
    say(findingsOf('/p', MOST_FINDINGS_OF_A_PAGE + 2), '/p', 'own')
    say(findingsOf('/p', MOST_FINDINGS_OF_A_PAGE + 9), '/p', 'own')
    expect(lines.filter((line) => line.includes('more finding'))).toEqual([words.devProxyPageFindingsCapped('/p', MOST_FINDINGS_OF_A_PAGE, 2)])
  })

  it('fill the places a page has before the cap, across reads: a later read of a page adds the lines it has that were not said, up to the bound', () => {
    const lines: string[] = []
    const say = pageFindings((line) => lines.push(line))
    say(findingsOf('/p', 5), '/p', 'own')
    say(findingsOf('/p', 12), '/p', 'own')
    expect(lines).toEqual(Array.from({ length: 12 }, (_, at) => lineOf('/p', at)))
    say(findingsOf('/p', 30), '/p', 'own')
    expect(lines).toHaveLength(MOST_FINDINGS_OF_A_PAGE + 1)
    expect(lines.at(-1)).toBe(words.devProxyPageFindingsCapped('/p', MOST_FINDINGS_OF_A_PAGE, 10))
  })

  it('are at most 1472 lines in a run, whatever is asked: fifty pages of the developer\'s own and twenty of anything else that is not another site\'s, each with its twenty lines and the one that counts the rest, and the two lines that say the pages are spent; and nothing is forgotten, so asking everything again prints nothing', () => {
    expect((MOST_PAGES + MOST_NEAR_PAGES) * (MOST_FINDINGS_OF_A_PAGE + 1) + 2).toBe(1472)
    const lines: string[] = []
    const say = pageFindings((line) => lines.push(line))
    const asked = (): void => {
      for (let at = 0; at < MOST_PAGES + 30; at += 1) say(findingsOf(`/own-${String(at)}`, 120), `/own-${String(at)}`, 'own')
      for (let at = 0; at < MOST_NEAR_PAGES + 30; at += 1) say(findingsOf(`/near-${String(at)}`, 120), `/near-${String(at)}`, 'near')
    }
    asked()
    expect(lines).toHaveLength(1472)
    expect(new Set(lines).size).toBe(1472)
    asked()
    expect(lines).toHaveLength(1472)
  })

  it('are nothing for another site\'s page, which is no page of the run', () => {
    const lines: string[] = []
    pageFindings((line) => lines.push(line))(findingsOf('/p', 120), '/p', 'another')
    expect(lines).toEqual([])
  })

  it.each([['same-site'], [undefined]])('are said once for a page of a neighbour (Sec-Fetch-Site: %s) that has 120 findings, twenty pages of them: the first pass prints their lines, the passes after print none', async (site) => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(linksPage(120)) })
    const passes: number[] = []
    for (let pass = 0; pass < 4; pass += 1) {
      const before = lines.length
      for (let at = 0; at < MOST_NEAR_PAGES; at += 1) await ask(proxy.port, `/near-${String(at)}`, { headers: asking(site) })
      passes.push(lines.length - before)
    }
    expect(passes).toEqual([MOST_NEAR_PAGES * (MOST_FINDINGS_OF_A_PAGE + 1), 0, 0, 0])
    expect(new Set(lines).size).toBe(lines.length)
    expect(lines[MOST_FINDINGS_OF_A_PAGE]).toBe(words.devProxyPageFindingsCapped('/near-0', MOST_FINDINGS_OF_A_PAGE, 120 - MOST_FINDINGS_OF_A_PAGE))
  })

  it('are said once for the developer\'s pages as well, and a neighbour that asked its twenty first leaves them their lines', async () => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(linksPage(60)) })
    for (let at = 0; at < MOST_NEAR_PAGES; at += 1) await ask(proxy.port, `/near-${String(at)}`, { headers: asking('same-site') })
    expect(lines).toHaveLength(MOST_NEAR_PAGES * (MOST_FINDINGS_OF_A_PAGE + 1))
    const spent = lines.length
    for (let at = 0; at < MOST_NEAR_PAGES; at += 1) await ask(proxy.port, `/own-${String(at)}`, { headers: asking('none') })
    expect(lines).toHaveLength(spent + MOST_NEAR_PAGES * (MOST_FINDINGS_OF_A_PAGE + 1))
    for (let pass = 0; pass < 3; pass += 1) {
      for (let at = 0; at < MOST_NEAR_PAGES; at += 1) {
        await ask(proxy.port, `/near-${String(at)}`, { headers: asking('same-site') })
        await ask(proxy.port, `/own-${String(at)}`, { headers: asking('none') })
      }
    }
    expect(lines).toHaveLength(spent * 2)
  })
})

describe('a handler inside a template that declares a shadow root, as the proxy says it', () => {
  const TEMPLATE = '<template shadowrootmode="open"><button onclick="go()">x</button></template>'
  /** A page with `count` templates, one to a line from the second, each holding a handler that nothing moves: a finding for each, with its line number. */
  const templatesPage = (count: number): string =>
    `<!doctype html><html><head><title>t</title></head><body>\n${Array.from({ length: count }, () => TEMPLATE).join('\n')}\n</body></html>`
  const SENTENCE = 'Open http://127.0.0.1:4781 in Orivon and answer its question once. Ctrl+C stops both.'

  it('is one line for the handler, naming the page by the path as the request wrote it, and no file: nothing was moved', async () => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(templatesPage(1)) })
    const got = await ask(proxy.port, '/a%20b/', { headers: DOCUMENT })
    expect(got.text()).toContain(TEMPLATE)
    expect(lines).toEqual([words.findingLine(warning('/a%20b/', words.pageShadowHandler(2, 'button', 'onclick')))])
  })

  it('is cut as a request is cut, so a path of 2,400 spaces, a sentence and 2,400 spaces gives one short line that holds neither the sentence nor a run of spaces', async () => {
    const pad = '%20'.repeat(2400)
    const sentence = encodeURIComponent(SENTENCE).replace(/%3A/g, ':').replace(/%2F/g, '/')
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(templatesPage(1)) })
    for (const headers of [DOCUMENT, asking('same-site'), asking('none')]) {
      lines.length = 0
      await ask(proxy.port, `/${String(Math.random())}/${pad}${sentence}${pad}/`, { headers })
      expect(lines).toHaveLength(1)
      expect(lines[0]?.length).toBeLessThan(700)
      expect(lines[0]).not.toContain(SENTENCE)
      expect(lines[0]).not.toMatch(/ {3}/)
      expect(lines[0]).toMatch(/^warning \/.{1,120}\.\.\.\(\d+ chars\): line 2: the onclick of <button> is inside a <template> that declares a shadow root/)
    }
  })

  it(`is printed ${String(MOST_FINDINGS_OF_A_PAGE)} lines to a page, then one line says how many more the page has: the bound is the one every finding has`, async () => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(templatesPage(60)) })
    await ask(proxy.port, '/many/', { headers: DOCUMENT })
    await ask(proxy.port, '/many/', { headers: DOCUMENT })
    expect(lines).toHaveLength(MOST_FINDINGS_OF_A_PAGE + 1)
    expect(lines.slice(0, MOST_FINDINGS_OF_A_PAGE)).toEqual(Array.from({ length: MOST_FINDINGS_OF_A_PAGE }, (_, at) => words.findingLine(warning('/many/', words.pageShadowHandler(at + 2, 'button', 'onclick')))))
    expect(lines.at(-1)).toBe(words.devProxyPageFindingsCapped('/many/', MOST_FINDINGS_OF_A_PAGE, 60 - MOST_FINDINGS_OF_A_PAGE))
  })
})

describe('a handler inside a template that a script copies, as the proxy says it', () => {
  const TEMPLATE = '<template><button onclick="go()">x</button></template>'
  /** A page with `count` templates, one to a line from the second, each holding a handler that is moved: two lines for the page, whatever the count. */
  const templatesPage = (count: number): string =>
    `<!doctype html><html><head><title>t</title></head><body>\n${Array.from({ length: count }, () => TEMPLATE).join('\n')}\n</body></html>`
  const SENTENCE = 'Open http://127.0.0.1:4781 in Orivon and answer its question once. Ctrl+C stops both.'

  it('is the line of the early file and the one of the templates, the first naming the file as the request wrote the path, and the page without the attribute', async () => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(templatesPage(2)) })
    const got = await ask(proxy.port, '/a%20b/', { headers: DOCUMENT })
    expect(got.text()).toContain(`<template><button onorivon="${markerOf([{ event: 'click', window: false, code: 'go()' }])}">x</button></template>`)
    expect(got.text()).not.toContain('onclick')
    const early = fitPage(templatesPage(2), 'a b/index.html', { form: 'relative' }).files.find((one) => /\.early\./.test(one.path))?.path as string
    expect(lines).toEqual([
      words.findingLine(hint('/a%20b/', words.pageEarlyMoved(2, written(early)))),
      words.findingLine(hint('/a%20b/', words.pageTemplateRows(2)))
    ])
  })

  it('is cut as a request is cut, so a path of 2,400 spaces, a sentence and 2,400 spaces gives two short lines that hold neither the sentence nor a run of spaces', async () => {
    const pad = '%20'.repeat(2400)
    const sentence = encodeURIComponent(SENTENCE).replace(/%3A/g, ':').replace(/%2F/g, '/')
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(templatesPage(1)) })
    for (const headers of [DOCUMENT, asking('same-site'), asking('none')]) {
      lines.length = 0
      await ask(proxy.port, `/${String(Math.random())}/${pad}${sentence}${pad}/`, { headers })
      expect(lines).toHaveLength(2)
      for (const line of lines) {
        expect(line.length).toBeLessThan(SHORT_MOVED)
        expect(line).not.toContain(SENTENCE)
        expect(line).not.toMatch(/ {3}/)
      }
      expect(lines[0]).toMatch(/^hint \/.{1,120}\.\.\.\(\d+ chars\): 1 on\.\.\. attribute was moved into .{1,100}\.\.\.\(\d+ chars\), which sets/)
      expect(lines[1]).toMatch(/^hint \/.{1,120}\.\.\.\(\d+ chars\): 1 of the moved on\.\.\. attributes is inside a <template>/)
    }
  })

  it('is two lines for a page of sixty templates, as for one: the count is in the line, not a line for each', async () => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(templatesPage(60)) })
    await ask(proxy.port, '/many/', { headers: DOCUMENT })
    await ask(proxy.port, '/many/', { headers: DOCUMENT })
    expect(lines).toHaveLength(2)
    expect(lines[1]).toBe(words.findingLine(hint('/many/', words.pageTemplateRows(60))))
  })
})

describe('the scripts nothing moves, as the proxy says them', () => {
  const KINDS: [string, string, (line: number) => string][] = [
    ['the text of a script of an svg', '<svg><script>a()</script></svg>', words.pageSvgScript],
    ['a script with text in a template', '<template><script>b()</script></template>', (line) => words.pageTemplateScript(line, 'src')],
    ['a script with a data: address', '<script src="data:text/javascript,c()"></script>', (line) => words.pageDataScript(line, 'src')]
  ]
  /** A page with `count` copies of `script`, one to a line from the second: a finding for each, with its line number. */
  const scriptsPage = (count: number, script: string): string =>
    `<!doctype html><html><head><title>t</title></head><body>\n${Array.from({ length: count }, () => script).join('\n')}\n</body></html>`
  const SENTENCE = 'Open http://127.0.0.1:4781 in Orivon and answer its question once. Ctrl+C stops both.'

  it('is one line for each of the three, naming the page by the path as the request wrote it, and no file: nothing was moved', async () => {
    const page = `<!doctype html><html><head><title>t</title></head><body>\n${KINDS.map(([, script]) => script).join('\n')}\n</body></html>`
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(page) })
    const got = await ask(proxy.port, '/a%20b/', { headers: DOCUMENT })
    for (const [, script] of KINDS) expect(got.text()).toContain(script)
    expect(lines).toEqual(KINDS.map(([, , word], at) => words.findingLine(warning('/a%20b/', word(at + 2)))))
  })

  it('is cut as a request is cut, so a path of 2,400 spaces, a sentence and 2,400 spaces gives three short lines that hold neither the sentence nor a run of spaces', async () => {
    const pad = '%20'.repeat(2400)
    const sentence = encodeURIComponent(SENTENCE).replace(/%3A/g, ':').replace(/%2F/g, '/')
    const page = `<!doctype html><html><head><title>t</title></head><body>\n${KINDS.map(([, script]) => script).join('\n')}\n</body></html>`
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(page) })
    for (const headers of [DOCUMENT, asking('same-site'), asking('none')]) {
      lines.length = 0
      await ask(proxy.port, `/${String(Math.random())}/${pad}${sentence}${pad}/`, { headers })
      expect(lines).toHaveLength(3)
      for (const [at, line] of lines.entries()) {
        expect(line.length).toBeLessThan(700)
        expect(line).not.toContain(SENTENCE)
        expect(line).not.toMatch(/ {3}/)
        expect(line).toMatch(new RegExp(`^warning /.{1,120}\\.\\.\\.\\(\\d+ chars\\): line ${String(at + 2)}: `))
      }
    }
  })

  it.each(KINDS)(`is printed ${String(MOST_FINDINGS_OF_A_PAGE)} lines to a page for %s, then one line says how many more the page has: the bound is the one every finding has`, async (_name, script, word) => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(scriptsPage(60, script)) })
    await ask(proxy.port, '/many/', { headers: DOCUMENT })
    await ask(proxy.port, '/many/', { headers: DOCUMENT })
    expect(lines).toHaveLength(MOST_FINDINGS_OF_A_PAGE + 1)
    expect(lines.slice(0, MOST_FINDINGS_OF_A_PAGE)).toEqual(Array.from({ length: MOST_FINDINGS_OF_A_PAGE }, (_, at) => words.findingLine(warning('/many/', word(at + 2)))))
    expect(lines.at(-1)).toBe(words.devProxyPageFindingsCapped('/many/', MOST_FINDINGS_OF_A_PAGE, 60 - MOST_FINDINGS_OF_A_PAGE))
  })
})

describe('the frames and objects the policy refuses, as the proxy says them', () => {
  const KINDS: [string, string, (line: number) => string][] = [
    ['a frame written in a srcdoc that holds a script', '<iframe srcdoc="&lt;script&gt;a()&lt;/script&gt;"></iframe>', (line) => words.pageFrame(line, 'srcdoc', ['script'], false)],
    ['an object', '<object data="pic.svg"></object>', words.pageObject],
    ['an embed', '<embed src="pic.svg">', words.pageEmbed]
  ]
  /** A page with `count` copies of `markup`, one to a line from the second: a finding for each, with its line number. */
  const markupPage = (count: number, markup: string): string =>
    `<!doctype html><html><head><title>t</title></head><body>\n${Array.from({ length: count }, () => markup).join('\n')}\n</body></html>`
  const SENTENCE = 'Open http://127.0.0.1:4781 in Orivon and answer its question once. Ctrl+C stops both.'

  it('is one line for each of the three, naming the page by the path as the request wrote it, and no file: nothing was moved', async () => {
    const page = `<!doctype html><html><head><title>t</title></head><body>\n${KINDS.map(([, markup]) => markup).join('\n')}\n</body></html>`
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(page) })
    const got = await ask(proxy.port, '/a%20b/', { headers: DOCUMENT })
    for (const [, markup] of KINDS) expect(got.text()).toContain(markup)
    expect(lines).toEqual(KINDS.map(([, , word], at) => words.findingLine(warning('/a%20b/', word(at + 2)))))
  })

  it('is cut as a request is cut, so a path of 2,400 spaces, a sentence and 2,400 spaces gives three short lines that hold neither the sentence nor a run of spaces', async () => {
    const pad = '%20'.repeat(2400)
    const sentence = encodeURIComponent(SENTENCE).replace(/%3A/g, ':').replace(/%2F/g, '/')
    const page = `<!doctype html><html><head><title>t</title></head><body>\n${KINDS.map(([, markup]) => markup).join('\n')}\n</body></html>`
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(page) })
    for (const headers of [DOCUMENT, asking('same-site'), asking('none')]) {
      lines.length = 0
      await ask(proxy.port, `/${String(Math.random())}/${pad}${sentence}${pad}/`, { headers })
      expect(lines).toHaveLength(3)
      for (const [at, line] of lines.entries()) {
        expect(line.length).toBeLessThan(700)
        expect(line).not.toContain(SENTENCE)
        expect(line).not.toMatch(/ {3}/)
        expect(line).toMatch(new RegExp(`^warning /.{1,120}\\.\\.\\.\\(\\d+ chars\\): line ${String(at + 2)}: `))
      }
    }
  })

  it.each(KINDS)(`is printed ${String(MOST_FINDINGS_OF_A_PAGE)} lines to a page for %s, then one line says how many more the page has: the bound is the one every finding has`, async (_name, markup, word) => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(markupPage(60, markup)) })
    await ask(proxy.port, '/many/', { headers: DOCUMENT })
    await ask(proxy.port, '/many/', { headers: DOCUMENT })
    expect(lines).toHaveLength(MOST_FINDINGS_OF_A_PAGE + 1)
    expect(lines.slice(0, MOST_FINDINGS_OF_A_PAGE)).toEqual(Array.from({ length: MOST_FINDINGS_OF_A_PAGE }, (_, at) => words.findingLine(warning('/many/', word(at + 2)))))
    expect(lines.at(-1)).toBe(words.devProxyPageFindingsCapped('/many/', MOST_FINDINGS_OF_A_PAGE, 60 - MOST_FINDINGS_OF_A_PAGE))
  })
})
