// What docs/site-dev.md and the `preview` bullet of docs/cli-site.md promise of who may ask, held to the function both servers share and to the
// servers themselves: another site's page gets a 403 for what is not the opening of a page, is still answered when it opens one (a link, a posted
// form, a frame, an object), and two limits stand (a browser that sends no fetch metadata, and the other ports of this computer).
import { describe, expect, it } from 'vitest'
import { MOST_PAGES } from '../src/dev/proxy-log.ts'
import { requestRefusal } from '../src/host-guard.ts'
import type { HostWords } from '../src/host-guard.ts'
import { page, read } from '../../../scripts/docs-site-support.ts'
import { accepting, ask, front, frontUpgrades, open } from './dev-proxy-support.ts'
import { ask as previewAsk, previewCopy, start } from './preview-support.ts'

const say: HostWords = { foreign: (host) => `foreign ${host}`, none: 'no host', crossSite: (mode) => `cross-site ${mode}` }
const raw = (...pairs: string[]): string[] => ['Host', '127.0.0.1:4780', ...pairs]
const fetching = (site: string, mode: string, dest?: string): string[] =>
  raw('Sec-Fetch-Site', site, 'Sec-Fetch-Mode', mode, ...(dest === undefined ? [] : ['Sec-Fetch-Dest', dest]))
const headers = (site: string, mode: string, dest: string): Record<string, string> => ({ 'sec-fetch-site': site, 'sec-fetch-mode': mode, 'sec-fetch-dest': dest })

const REFUSED = 'gets a 403 for anything it asks that is not the opening of a page (a script, an image, a `fetch`), so it cannot read or probe what you are working on through the proxy'
const ANSWERED = 'A page it opens is still answered, whatever its method: by a link, a posted form, a frame, an `<object>` or an `<embed>`, so a sign-in that returns by a posted form works during `dev`. The proxy adds no reach by this: the same request can be sent to your dev server\'s own port.'
const LIMITS = 'Two limits: a browser that sends no fetch metadata (`Sec-Fetch-Site`) is answered whatever it asks, and other ports of this computer are not the proxy\'s to guard.'

describe('site-dev.md on who may ask', () => {
  it('says what another site\'s page is refused and what it is still answered, and the two limits', async () => {
    const text = await page('site-dev')
    expect(text).toContain(`**Another site's page** ${REFUSED}.`)
    expect(text).toContain(ANSWERED)
    expect(text).toContain(LIMITS)
    expect(text).toContain('a request addressed to any other name gets a 403 with a sentence')
    expect(text).not.toContain('so a page of another site cannot reach your dev server through the proxy')
  })

  it('says what the proxy prints about a page, and for how many pages', async () => {
    const text = await page('site-dev')
    expect(MOST_PAGES).toBe(50)
    expect(text).toContain('What the proxy finds in a page is printed once for the page, named by its path as your browser asked for it, for the first fifty pages of a run; a page that a page of another site opens prints nothing.')
  })

  it.each([
    ['a script', fetching('cross-site', 'no-cors', 'script')],
    ['an image', fetching('cross-site', 'no-cors', 'image')],
    ['a `fetch` that reads the answer', fetching('cross-site', 'cors', 'empty')],
    ['a `fetch` that cannot', fetching('cross-site', 'no-cors', 'empty')]
  ])('refuses %s of another site\'s page, which is what the page says it refuses', (_name, request) => {
    expect(requestRefusal(request, say)?.sentence).toMatch(/^cross-site /)
  })

  it.each([
    ['a link', fetching('cross-site', 'navigate', 'document')],
    ['a posted form, which is a page load too', fetching('cross-site', 'navigate', 'document')],
    ['a frame', fetching('cross-site', 'navigate', 'iframe')],
    ['an `<object>`', fetching('cross-site', 'navigate', 'object')],
    ['an `<embed>`', fetching('cross-site', 'navigate', 'embed')],
    ['a request of a browser that sends no fetch metadata', raw()],
    ['a request from a page on another port of 127.0.0.1, which is the same site', fetching('same-site', 'no-cors', 'script')]
  ])('answers %s, as the page says', (_name, request) => {
    expect(requestRefusal(request, say)).toBeUndefined()
  })

  it('answers a form another site posts, an object and an embed it loads, through the proxy itself: the dev server sees the method, the body and the other site\'s Origin', async () => {
    const { proxy, dev } = await front((req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }).end('the dev server') })
    const form = await ask(proxy.port, '/api/do', { method: 'POST', body: 'action=1', headers: { ...headers('cross-site', 'navigate', 'document'), origin: 'https://other.example', 'content-type': 'application/x-www-form-urlencoded' } })
    expect([form.status, form.text()]).toEqual([200, 'the dev server'])
    expect([dev.seen[0]?.method, dev.seen[0]?.headers.origin]).toEqual(['POST', 'https://other.example'])
    for (const dest of ['object', 'embed']) expect((await ask(proxy.port, `/as-${dest}`, { headers: headers('cross-site', 'navigate', dest) })).status, dest).toBe(200)
    expect(dev.seen.map((one) => one.url)).toEqual(['/api/do', '/as-object', '/as-embed'])
  })

  it('refuses a script, an image and a fetch of another site\'s page through the proxy itself: the dev server is not asked', async () => {
    const { proxy, dev } = await front((req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }).end('the dev server') })
    for (const [mode, dest] of [['no-cors', 'script'], ['no-cors', 'image'], ['cors', 'empty']] as const) {
      expect((await ask(proxy.port, '/x', { headers: headers('cross-site', mode, dest) })).status, dest).toBe(403)
    }
    expect(dev.seen).toEqual([])
  })

  it('answers a request that says nothing of where it comes from, whatever it asks', async () => {
    const { proxy } = await front((req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }).end('the dev server') })
    expect((await ask(proxy.port, '/x', { method: 'POST', body: 'a=1' })).status).toBe(200)
  })

  it('takes a WebSocket by its Origin and not by fetch metadata, which the page does not claim to judge', async () => {
    const { proxy, upgraded } = await frontUpgrades(accepting(Buffer.alloc(0)))
    const opened = await open(proxy.port, '/', { Origin: `http://127.0.0.1:${String(proxy.port)}`, ...headers('cross-site', 'websocket', 'websocket') })
    expect('socket' in opened && opened.status).toBe(101)
    expect((await upgraded(0)).url).toBe('/')
  })
})

describe('cli-site.md on who may ask of `preview`', () => {
  const REFUSES = 'From another site\'s page, anything that is not the opening of a page (a script, an image, a `fetch`) gets the same 403, so it cannot read or probe the folder through `preview`'
  const ANSWERS = 'a page it opens, by a link, a posted form or a frame, is answered like any request (a posted form gets the 405 every method but GET and HEAD gets)'
  const LIMITS_PREVIEW = 'A browser that sends no fetch metadata is answered whatever it asks, and other ports of this computer are not `preview`\'s to guard.'

  it('says the same of preview: what is refused, what is answered, and the two limits', async () => {
    const text = await page('cli-site')
    expect(text).toContain('- **Who may ask:** a request addressed to `127.0.0.1`, `localhost` or `[::1]`; any other name gets a 403 with a sentence and no byte of a file.')
    expect(text).toContain(REFUSES)
    expect(text).toContain(ANSWERS)
    expect(text).toContain(LIMITS_PREVIEW)
  })

  it('answers a page another site opens by a link or a frame with the file, a posted form with the 405 every POST gets, and refuses a script, an image and a fetch with no byte of a file', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    for (const dest of ['document', 'iframe', 'object']) expect((await previewAsk(port, '/app.js', { headers: headers('cross-site', 'navigate', dest) })).status, dest).toBe(200)
    expect((await previewAsk(port, '/app.js', { method: 'POST', headers: headers('cross-site', 'navigate', 'document') })).status).toBe(405)
    for (const [mode, dest] of [['no-cors', 'script'], ['no-cors', 'image'], ['cors', 'empty']] as const) {
      expect((await previewAsk(port, '/app.js', { headers: headers('cross-site', mode, dest) })).status, dest).toBe(403)
    }
    expect((await previewAsk(port, '/app.js')).status).toBe(200)
    await started.stop()
  })

  it('stays under the size of a page', async () => {
    expect(Buffer.byteLength(await read('docs/cli-site.md'))).toBeLessThanOrEqual(12288)
  })
})
