// A page the dev server answers at an address that holds a control character, U+2028 or U+2029. The name a page is fitted by in `dev` is the decoded path of the request, which a page
// of another site chooses when it opens the dev address, and no file of a site is named so: such an answer goes on as the dev server gave it, is not fitted, makes no file, and is
// said as every answer that goes on as it came, in the bounds every line of the proxy has.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { warning } from '../src/findings.ts'
import * as words from '../src/words.ts'
import { ask, DOCUMENT, front } from './dev-proxy-support.ts'

const HTML = { 'content-type': 'text/html; charset=utf-8' }
/** A page with a handler, which a dev server answers at every path, as a single-page app's fallback does. */
const PAGE = '<!doctype html><html><head><title>t</title></head><body><button onclick="go()">x</button></body></html>'
/** The navigation a page of another site makes to the dev address in a frame: the host guard lets it through, since a navigation is all such a page may ask. */
const FRAME = { ...DOCUMENT, 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'iframe' }
/** A path as a request writes it, and the one name the proxy would fit that page by. */
const PATHS = [
  '/x%0Aalert(document.domain)%3B%0A%3C!--',
  '/x%0Dalert(1)%3B%0D%3C!--',
  '/x%0D%0Aalert(1)%3B%0D%0A%3C!--',
  '/deep/x%E2%80%A8alert(6)%3B%E2%80%A8%3C!--',
  '/x%E2%80%A9alert(7)%3B%E2%80%A9%3C!--',
  '/x%00y',
  '/x%09y',
  '/x%1Fy',
  '/x%7Fy',
  '/folder%0A/'
]

/** The address a browser asks the proxy for the file that `fitPage` names beside a page at `path`: the one the page's own script tag gives. */
const fileAddress = (path: string): string => {
  const name = decodeURIComponent(path).replace(/^\/+/, '')
  const fitted = fitPage(PAGE, name.endsWith('/') ? `${name}index.html` : name)
  return `/${(fitted.files[0]?.path ?? '').split('/').map(encodeURIComponent).join('/')}`
}

describe('a page at an address that holds a control character, U+2028 or U+2029', () => {
  it.each(PATHS)('is passed on as the dev server answered it, with no fitting and no file, and its file is the dev server\'s to answer: %s', async (path) => {
    const { dev, proxy } = await front((_req, res) => { res.writeHead(200, HTML).end(PAGE) })
    const got = await ask(proxy.port, path, { headers: FRAME })
    expect(got.status).toBe(200)
    expect(got.text()).toBe(PAGE)
    expect(got.text()).not.toContain('data-orivon-on')
    expect(dev.seen.map((row) => row.url)).toEqual([path])
    const file = fileAddress(path)
    expect(file).toMatch(/\.early\.[0-9a-f]{12}\.js$/)
    const asked = await ask(proxy.port, file, { headers: { accept: '*/*', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'script' } })
    expect(asked.headers['content-type']).toBe('text/html; charset=utf-8')
    expect(asked.text()).toBe(PAGE)
  })

  it('is passed on the same for the developer\'s own request, and says so once, in the words of an answer that goes on as it came, naming the path as the request wrote it', async () => {
    const { proxy, lines } = await front((_req, res) => { res.writeHead(200, HTML).end(PAGE) })
    for (const path of PATHS) {
      lines.length = 0
      expect((await ask(proxy.port, path, { headers: DOCUMENT })).text(), path).toBe(PAGE)
      expect(lines, path).toEqual([words.findingLine(warning(path, words.devProxyNotAPage))])
      expect(lines[0], path).toMatch(/^[\x20-\x7e]*$/)
      lines.length = 0
      await ask(proxy.port, path, { headers: DOCUMENT })
      expect(lines, `${path} is said once`).toEqual([])
    }
  })

  it('is said by no line when a page of another site asked for it, which changes nothing the proxy prints', async () => {
    const { proxy, lines } = await front((_req, res) => { res.writeHead(200, HTML).end(PAGE) })
    for (const path of PATHS) await ask(proxy.port, path, { headers: FRAME })
    expect(lines).toEqual([])
  })

  it('is said by one short line for a path of 2,400 spaces and a sentence around the character, cut as a request is cut', async () => {
    const pad = '%20'.repeat(2400)
    const { proxy, lines } = await front((_req, res) => { res.writeHead(200, HTML).end(PAGE) })
    await ask(proxy.port, `/${pad}%0Aalert(1)%0A${pad}/`, { headers: DOCUMENT })
    expect(lines).toHaveLength(1)
    expect(lines[0]?.length).toBeLessThan(700)
    expect(lines[0]).not.toMatch(/ {3}/)
    expect(lines[0]).toMatch(/^warning \/.{1,120}\.\.\.\(\d+ chars\): has a control character/)
  })

  it('leaves the page at an address with none of them fitted, as it was: a space, a letter with an accent, a tab-free deep path', async () => {
    for (const path of ['/a%20b/', '/caf%C3%A9/page', '/deep/er/index.html', '/x%7Ey']) {
      const { proxy } = await front((_req, res) => { res.writeHead(200, HTML).end(PAGE) })
      const got = await ask(proxy.port, path, { headers: DOCUMENT })
      expect(got.text(), path).toMatch(/data-orivon-on="[0-9a-f]{16}"/)
    }
  })
})
