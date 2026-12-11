// What docs/site-dev.md and the `preview` bullet of docs/cli-site.md promise of who may ask, held to the function both servers share and to the
// servers themselves: another site's page gets a 403 for what is not the opening of a page, is still answered when it opens one (a link, a posted
// form, a frame, an object), and two limits stand (a browser that sends no fetch metadata, and the other ports of this computer).
import { connect } from 'node:net'
import { describe, expect, it } from 'vitest'
import { PACED_PIECES } from '../src/dev/proxy-body.ts'
import { MOST_FINDINGS_OF_A_PAGE, MOST_LINES_OF_A_KIND, MOST_NEAR_PAGES, MOST_PAGES, MOST_UNREACHED } from '../src/dev/proxy-log.ts'
import { MAX_FILES, MAX_FOREIGN_FILES } from '../src/dev/proxy-store.ts'
import { requestRefusal } from '../src/host-guard.ts'
import type { HostWords } from '../src/host-guard.ts'
import { page, read } from '../../../scripts/docs-site-support.ts'
import { accepting, ask, front, frontUpgrades, hasIpv6Loopback, open } from './dev-proxy-support.ts'
import { ask as previewAsk, previewCopy, start } from './preview-support.ts'

const say: HostWords = { foreign: (host) => `foreign ${host}`, none: 'no host', crossSite: (mode) => `cross-site ${mode}` }
const raw = (...pairs: string[]): string[] => ['Host', '127.0.0.1:4780', ...pairs]
const fetching = (site: string, mode: string, dest?: string): string[] =>
  raw('Sec-Fetch-Site', site, 'Sec-Fetch-Mode', mode, ...(dest === undefined ? [] : ['Sec-Fetch-Dest', dest]))
const headers = (site: string, mode: string, dest: string): Record<string, string> => ({ 'sec-fetch-site': site, 'sec-fetch-mode': mode, 'sec-fetch-dest': dest })

const REFUSED = 'gets a 403 for anything it asks that is not the opening of a page (a script, an image, a `fetch`), so it cannot read what you are working on through the proxy'
const ANSWERED = 'A page it opens is still answered, whatever its method: by a link, a posted form, a frame, an `<object>` or an `<embed>`, so a sign-in that returns by a posted form works during `dev`. The proxy adds no reach by this: the same request can be sent to your dev server\'s own port. It can still learn whether an address answers: a frame or an `<object>` it opens says whether it loaded.'
const LIMITS = 'Two limits: a browser that sends no fetch metadata (`Sec-Fetch-Site`) is answered whatever it asks, and a page on another port of this computer counts as your own site\'s neighbour (`same-site`): it is answered for everything, and what the proxy finds in the pages it asks for is printed apart from yours, for twenty pages at most.'
const OPEN = '**Open** `http://127.0.0.1:<port>`: the proxy listens on `127.0.0.1` only, so the same port under `localhost` works where `localhost` names `127.0.0.1`, and `[::1]` does not reach it. A request addressed to any other name gets a 403 with a sentence.'
const PRINTS = '**What the proxy prints** about a page is printed once: a line is never printed twice in a run, and a page has twenty lines at most, then one line that says how many more it has (each line is named by the page\'s path as your browser asked for it: escaped, never decoded, cut at 100 characters, as is the file a moved `on...` attribute went into; two pages whose paths differ only after the cut have the same name, so a line one of them has is not printed again for the other). That holds for the first fifty pages your own browser opens: a request that says `Sec-Fetch-Site: same-origin` or `none`. A page that a page of another site opens prints nothing. A request that says `same-site`, or nothing, has twenty pages of its own, which cannot spend yours, so a run prints 1,472 lines about pages at most. No other line is unbounded: after ten different values of one kind (a host, an origin, a fetch mode, an answer the proxy cannot write, a connection that closed while a body was sent) one line says that no more are printed, and the dev server\'s stops are said twenty times for your own browser\'s requests and, counted apart, twenty times for every other request that is not another site\'s. A request that another site\'s page started and that fails on its way to the dev server prints nothing and changes nothing the proxy knows of the dev server.'
const THE_PROXY = '**The proxy** answers `/.well-known/orivon.json` with the manifest composed from `orivon.json`, read again at every request, fits each HTML page as `build` does, makes each page of a site that waits for its permissions wait as `build` does ([the visitor page](visitor-page.md#in-orivon-before-the-grant)), and passes the rest through, the hot-reload socket included. An answer your dev server gives before it has read a posted body (a 413 for one that is too large) reaches the browser as the dev server gave it when the proxy reads it before a write of the body finds the connection closed. When the write finds it closed first, the answer is lost with the connection and the browser gets a 502 that says the connection closed while the body was being sent; the log says that once for each code. Neither is a stop of your dev server. With the dev server in a process of its own, measured on one computer, under one answer in a hundred was lost (provisional: no spec holds that rate, they hold what is said of either case). The files of the pages it fitted are kept in memory (512 files, the oldest dropped first); those of a page that another site opens are kept apart, thirty-two at most, so another site\'s pages cannot push out the files of yours. A page opened at the dev server\'s own address is not fitted, so it works in Orivon only when it carries no inline script.'

describe('site-dev.md on who may ask', () => {
  it('says what another site\'s page is refused and what it is still answered, and the two limits', async () => {
    const text = await page('site-dev')
    expect(text).toContain(`**Another site's page** ${REFUSED}.`)
    expect(text).toContain(ANSWERED)
    expect(text).toContain(LIMITS)
    expect(text).not.toContain('so a page of another site cannot reach your dev server through the proxy')
    expect(text).not.toContain('cannot read or probe')
  })

  it('says where the proxy can be opened: at 127.0.0.1, and under localhost where that names it, never at [::1], which it does not listen on', async () => {
    const text = await page('site-dev')
    expect(text).toContain(OPEN)
    expect(text).not.toContain('or the same port under `localhost` or `[::1]`')
    const { proxy } = await front((_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }).end('the dev server') })
    expect((await ask(proxy.port, '/', { headers: { host: `localhost:${String(proxy.port)}` } })).status).toBe(200)
    if (await hasIpv6Loopback()) {
      const refused = await new Promise<string>((done) => {
        const socket = connect(proxy.port, '::1')
        socket.on('connect', () => { socket.destroy(); done('connected') })
        socket.on('error', (error: NodeJS.ErrnoException) => { done(String(error.code)) })
      })
      expect(refused).toBe('ECONNREFUSED')
    }
  })

  it('says that a frame or an object another site opens learns whether the address answers: the dev server\'s own status is what that page gets', async () => {
    const { proxy } = await front((req, res) => { res.writeHead(req.url === '/yes' ? 200 : 404, { 'content-type': 'text/plain' }).end('x') })
    for (const dest of ['iframe', 'object']) {
      const got = await Promise.all(['/yes', '/no'].map(async (path) => (await ask(proxy.port, path, { headers: headers('cross-site', 'navigate', dest) })).status))
      expect(got, dest).toEqual([200, 404])
    }
  })

  it('says what the proxy prints, for how many pages and how many lines of each, and what bounds every other line', async () => {
    const text = await page('site-dev')
    expect([MOST_PAGES, MOST_NEAR_PAGES, MOST_FINDINGS_OF_A_PAGE, MOST_LINES_OF_A_KIND, MOST_UNREACHED]).toEqual([50, 20, 20, 10, 20])
    expect((MOST_PAGES + MOST_NEAR_PAGES) * (MOST_FINDINGS_OF_A_PAGE + 1) + 2).toBe(1472)
    expect(text).toContain(PRINTS)
    expect(text).not.toContain('for the first fifty pages of a run; a page that a page of another site opens prints nothing.')
    expect(text).not.toContain('is printed once for the page, named by its path')
    expect(text).not.toContain('and the dev server\'s stops are said twenty times. A request')
  })

  it('says what the proxy does with an answer the dev server gave early, and where it keeps the files of another site\'s pages', async () => {
    const text = await page('site-dev')
    expect(text).toContain(THE_PROXY)
    expect([MAX_FILES, MAX_FOREIGN_FILES]).toEqual([512, 32])
    expect(text).not.toContain('**The proxy** answers `/.well-known/orivon.json` with the manifest composed from `orivon.json`, read again at every request, fits each HTML page as `build` does, and passes the rest through, the hot-reload socket included. A page opened')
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

describe('site-start.md on a project started through its framework', () => {
  it('says a Vite build is a production build whatever NODE_ENV the shell or a test runner has set, and leaves the variable as it found it', async () => {
    expect(await read('docs/site-start.md')).toContain('A Vite build is a production build whatever `NODE_ENV` the shell or a test runner has set, and leaves the variable as it found it;')
  })
})

describe('the CHANGELOG on what `dev` prints and sends again', () => {
  const changelog = async (): Promise<string> => (await read('CHANGELOG.md')).replace(/\s+/g, ' ')

  it('says which requests are sent again, as the proxy sends them: a GET, HEAD or OPTIONS with no body, held by dev-proxy-reach', async () => {
    const text = await changelog()
    expect(text).toContain('unless it is not a GET, HEAD or OPTIONS without a body, or the browser left')
    expect(text).not.toContain('unless it has a body or the browser left')
  })

  it('says what bounds the findings of a run: the developer\'s own pages and every other request that is not another site\'s, counted apart', async () => {
    const text = await changelog()
    expect(text).toContain(`prints the findings of its first fifty pages that the browser says are its own (\`same-origin\`, \`none\`) and of twenty pages of its own for every other request that is not another site's (\`same-site\`, no fetch metadata)`)
    expect(text).toContain('so a page on another port of this computer cannot spend the places of the developer\'s own pages')
    expect(text).not.toContain('or push the real lines off it')
    expect(text).not.toContain('which bounds what a browser that sends no fetch metadata can make it print')
  })

  it('says an answer teaches the proxy an address only while it knows none, not that it takes it from each answer', async () => {
    const text = await changelog()
    expect(text).toContain('an answer teaches the proxy an address only while it knows none')
    expect(text).not.toContain('it also takes the address from each answer')
  })

  it('has one entry for the bounds of the lines, with the numbers the constants give', async () => {
    const text = await changelog()
    const entry = /- `orivon-sdk dev` prints a bounded number of lines[^]*?(?= - `|### Changed)/.exec(text)?.[0] ?? ''
    expect(entry).toContain('cut at 100 characters')
    expect(entry).toContain(`After ten different values of one kind of line`)
    expect(entry).toContain('after twenty stops of the dev server')
    expect(entry).toContain('sixty hosts or sixty origins give eleven lines')
    expect(MOST_LINES_OF_A_KIND + 1).toBe(11)
    expect(entry).toContain('the developer\'s page is still named')
    expect(entry).toContain('`ENOTFOUND` in every form a caller asks in')
    expect(text.match(/- `orivon-sdk dev` prints a bounded number of lines/g)).toHaveLength(1)
  })

  it('has the bounds entry say what the last bounds changed: stops counted apart, twenty findings for a page, and no 502 for a form posted too large', async () => {
    const text = await changelog()
    const entry = /- `orivon-sdk dev` prints a bounded number of lines[^]*?(?= - `|### Changed)/.exec(text)?.[0] ?? ''
    expect(entry).toContain('after twenty stops of the dev server (counted apart for the developer\'s own requests and for every other request that is not another site\'s)')
    expect(entry).toContain('and a page prints twenty findings at most, each line once in a run')
    expect(entry).not.toContain('a form posted with a large body to a route that answers at once, which gave a 502')
  })

  it('has one entry for the last bounds, with the numbers the constants give', async () => {
    const text = await changelog()
    const entry = /- `orivon-sdk dev` says a page's findings once and at most twenty of them[^]*?(?= - `|### Changed)/.exec(text)?.[0] ?? ''
    expect(entry).not.toBe('')
    expect(MOST_FINDINGS_OF_A_PAGE).toBe(20)
    expect(entry).toContain('a run prints 1,472 lines about pages at most')
    expect((MOST_PAGES + MOST_NEAR_PAGES) * (MOST_FINDINGS_OF_A_PAGE + 1) + 2).toBe(1472)
    expect(entry).toContain('a 413 for a body that is too large) reaches the browser as the dev server gave it, for every asker and with no line, when the proxy reads it before a write finds the connection closed')
    expect(entry).toContain('which is every round with the dev server in the proxy\'s own process and not every round with it in a process of its own')
    expect(entry).toContain('a request with a body is still never sent again.')
    expect(entry).not.toContain('is still a stop')
    expect(entry).toContain('twenty times for every other request that is not another site\'s')
    expect(entry).toContain(`kept in a store of their own (${String(MAX_FOREIGN_FILES)} files, 1 MiB)`)
    expect(entry).toContain('`127.0.0.1 or localhost`')
    expect(text.match(/- `orivon-sdk dev` says a page's findings once/g)).toHaveLength(1)
  })
})

describe('the changelog on an answer the dev server gives early', () => {
  const changelog = async (): Promise<string> => (await read('CHANGELOG.md')).replace(/\s+/g, ' ')

  it('has one entry that says what the specs hold of it, which are not the rates, and that a line about a page is said once whichever page it is about', async () => {
    const text = await changelog()
    const entry = /- `orivon-sdk dev` says only what holds of an answer the dev server gives early[^]*?(?= - `|### Changed)/.exec(text)?.[0] ?? ''
    expect(entry).not.toBe('')
    expect(entry).toContain('the specs do not hold these numbers')
    expect(entry).toContain('a 502 whose words say that, with one line for each code under the cap of ten values that every kind of line has, and no stop of the dev server')
    expect(entry).toContain('a connection that breaks after the whole body was sent, with no answer on it, is still a stop')
    expect(entry).toContain('the text of every line printed is kept')
    expect(PACED_PIECES).toBe(16)
    expect(entry).toContain(`The first sixteen pieces of a body are now sent a millisecond apart`)
    expect(MOST_LINES_OF_A_KIND).toBe(10)
    expect(text.match(/- `orivon-sdk dev` says only what holds of an answer/g)).toHaveLength(1)
  })
})

describe('cli-site.md on who may ask of `preview`', () => {
  const REFUSES = 'From another site\'s page, anything that is not the opening of a page (a script, an image, a `fetch`) gets the same 403, so it cannot read or probe the folder through `preview`'
  const ANSWERS = 'a page it opens, by a link, a posted form or a frame, is answered like any request (a posted form gets the 405 every method but GET and HEAD gets)'
  const LIMITS_PREVIEW = 'A browser that sends no fetch metadata is answered whatever it asks, and other ports of this computer are not `preview`\'s to guard.'

  it('says the same of preview: what is refused, what is answered, and the two limits', async () => {
    const text = await page('cli-site')
    expect(text).toContain('- **Who may ask:** a request addressed to `127.0.0.1` or `localhost`; any other name gets a 403 with a sentence and no byte of a file.')
    expect(text).not.toContain('a request addressed to `127.0.0.1`, `localhost` or `[::1]`')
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
