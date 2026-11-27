// What the proxy prints about a page, and for whom. A finding is for the developer whose browser opened the page: a page that a page of
// another site started loading (the browser says so with `Sec-Fetch-Site: cross-site`) is answered as before and prints nothing, since
// the path it asks for is that other page's to choose. A path a line names is shown as `preview` shows a request, as written and cut
// at 100 characters, and a run prints the findings of the first pages it serves and no more.
import { describe, expect, it } from 'vitest'
import { MOST_PAGES } from '../src/dev/proxy-log.ts'
import { warning } from '../src/findings.ts'
import * as words from '../src/words.ts'
import { ask, DOCUMENT, front } from './dev-proxy-support.ts'

const HTML = { 'content-type': 'text/html; charset=utf-8' }
/** A page that gets one finding whatever its path is: an inline import map. */
const IMPORT_MAP = '<!doctype html><html><head><script type="importmap">{"imports":{}}</script></head><body></body></html>'
const FINDING = words.pageImportMap(1)

/** What a browser sends when the person opens a page, or the site's own page loads one: the pages that count toward the first fifty. */
const OWN = { ...DOCUMENT, 'sec-fetch-site': 'none', 'sec-fetch-mode': 'navigate' }

/** What a browser sends when a page of another site loads `dest` (a frame, an object) at this address. */
const another = (dest: string): Record<string, string> => ({ ...DOCUMENT, 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': dest })

const serving = (): Promise<Awaited<ReturnType<typeof front>>> => front((req, res) => { res.writeHead(200, HTML).end(IMPORT_MAP) })

describe('a page that a page of another site started loading', () => {
  it('is answered as before and prints no line, whatever its path says: the sentence of its own that 2,400 spaces would put at the start of a terminal row never reaches one', async () => {
    const { proxy, lines } = await serving()
    const spaces = '%20'.repeat(2400)
    const words80 = encodeURIComponent('Open http://127.0.0.1:4781 in Orivon and answer its question once. Ctrl+C stops both.').replace(/%3A/g, ':').replace(/%2F/g, '/')
    const got = await ask(proxy.port, `/${spaces}${words80}${spaces}/`, { headers: another('iframe') })
    expect(got.status).toBe(200)
    expect(got.text()).toContain('<link rel="orivon-manifest"')
    expect(lines).toEqual([])
  })

  it('prints no line for fifty distinct paths, and the finding for a page the developer then opens is still printed once', async () => {
    const { proxy, lines } = await serving()
    for (let n = 0; n < 50; n += 1) expect((await ask(proxy.port, `/flood-${String(n)}/`, { headers: another('iframe') })).status).toBe(200)
    expect(lines).toEqual([])
    await ask(proxy.port, '/flood-0/', { headers: DOCUMENT })
    await ask(proxy.port, '/flood-0/', { headers: DOCUMENT })
    expect(lines).toEqual([words.findingLine(warning('/flood-0/', FINDING))])
  })

  it.each([
    ['a link', { ...DOCUMENT, 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }],
    ['an object', another('object')],
    ['an embed', another('embed')],
    ['a request that names two sites', { ...another('iframe'), 'sec-fetch-site': 'same-site, cross-site' }]
  ])('prints no line when it is loaded as %s', async (_name, headers) => {
    const { proxy, lines } = await serving()
    expect((await ask(proxy.port, '/x', { headers })).status).toBe(200)
    expect(lines).toEqual([])
  })

  it.each<[string, Record<string, string>, string | Buffer]>([
    ['a compression the proxy does not decode', { ...HTML, 'content-encoding': 'zstd' }, 'not compressed'],
    ['a broken compression', { ...HTML, 'content-encoding': 'gzip' }, 'not gzip at all'],
    ['text that is not UTF-8', HTML, Buffer.from([0x3c, 0x68, 0x74, 0x6d, 0x6c, 0x3e, 0xe9])]
  ])('prints no line for %s either: every kind of finding is the developer\'s own', async (_name, headers, body) => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, headers).end(body) })
    const got = await ask(proxy.port, '/x', { headers: another('iframe') })
    expect([got.status, got.body.equals(Buffer.from(body))]).toEqual([200, true])
    expect(lines).toEqual([])
  })
})

describe('a page the developer opens', () => {
  it('is named by its path as the request wrote it: escaped, not decoded, with no query', async () => {
    const { proxy, lines } = await serving()
    await ask(proxy.port, '/a%20b/%e2%82%ac?q=%1b[2J&r=1', { headers: DOCUMENT })
    expect(lines).toEqual([words.findingLine(warning('/a%20b/%e2%82%ac', FINDING))])
  })

  it('is named by the path of the request when the browser says nothing of where it comes from, cut as preview cuts a request, so a long path is one short line with no space of its own', async () => {
    const { proxy, lines } = await serving()
    const path = `/${'%20'.repeat(2400)}end/`
    await ask(proxy.port, path, { headers: DOCUMENT })
    expect(lines).toEqual([words.findingLine(warning(words.requestTarget(path), FINDING))])
    expect(lines[0]).toBe(`warning /${'%20'.repeat(33)}...(7205 chars): ${FINDING}`)
  })

  it('is named the way preview names a request: one function cuts and escapes the path for both', async () => {
    const { proxy, lines } = await serving()
    const path = `/${'a'.repeat(150)}`
    await ask(proxy.port, path, { headers: DOCUMENT })
    const shown = `/${'a'.repeat(99)}...(151 chars)`
    expect(words.requestTarget(path)).toBe(shown)
    expect(lines).toEqual([words.findingLine(warning(shown, FINDING))])
    expect(words.previewRequest('GET', path, 200)).toBe(`GET ${shown}  200`)
  })

  it('is told once for each page and its words, as before', async () => {
    const { proxy, lines } = await serving()
    for (let load = 0; load < 3; load += 1) await ask(proxy.port, '/same', { headers: DOCUMENT })
    expect(lines).toEqual([words.findingLine(warning('/same', FINDING))])
  })
})

describe('the findings of a run', () => {
  it(`are printed for the first ${String(MOST_PAGES)} pages the developer's own browser opens, and then one line says that no more are: the next pages are counted, not printed`, async () => {
    const { proxy, lines } = await serving()
    for (let n = 0; n < MOST_PAGES; n += 1) await ask(proxy.port, `/page-${String(n)}`, { headers: OWN })
    expect(lines).toHaveLength(MOST_PAGES)
    expect(lines.at(-1)).toBe(words.findingLine(warning(`/page-${String(MOST_PAGES - 1)}`, FINDING)))
    for (let n = MOST_PAGES; n < MOST_PAGES + 20; n += 1) await ask(proxy.port, `/page-${String(n)}`, { headers: OWN })
    expect(lines).toHaveLength(MOST_PAGES + 1)
    expect(lines.at(-1)).toBe(words.devProxyFindingsCapped(MOST_PAGES))
    await ask(proxy.port, '/page-0', { headers: OWN })
    expect(lines).toHaveLength(MOST_PAGES + 1)
  })

  it('count only the pages a developer opened: pages that other sites started loading take none of the places', async () => {
    const { proxy, lines } = await serving()
    for (let n = 0; n < MOST_PAGES + 5; n += 1) await ask(proxy.port, `/foreign-${String(n)}`, { headers: another('iframe') })
    for (let n = 0; n < MOST_PAGES; n += 1) await ask(proxy.port, `/own-${String(n)}`, { headers: OWN })
    expect(lines).toHaveLength(MOST_PAGES)
    expect(lines.every((line) => line.startsWith('warning /own-'))).toBe(true)
  })
})
