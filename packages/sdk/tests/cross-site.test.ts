// Another site's page gets no answer for anything but opening a page. A browser says where a request comes from (`Sec-Fetch-Site`)
// and what it is for (`Sec-Fetch-Mode`); the proxy to a dev server and `preview` both refuse a request that comes from another
// site and is not the opening of a page, in the function that decides who a server on loopback answers. A request that says
// nothing of the kind (a tool, an old browser), and any request from the page's own site, is answered as before.
import { describe, expect, it } from 'vitest'
import { askerOf, fromAnotherSite, requestRefusal } from '../src/host-guard.ts'
import type { HostWords } from '../src/host-guard.ts'
import * as words from '../src/words.ts'
import { accepting, ask, DOCUMENT, front, frontUpgrades, open, page, pageWith, sources } from './dev-proxy-support.ts'
import { bytesOf, previewCopy, ask as previewAsk, start, text } from './preview-support.ts'

const say: HostWords = { foreign: (host) => `foreign ${host}`, none: 'no host', crossSite: (mode) => `cross-site ${mode}` }
const raw = (...pairs: string[]): string[] => ['Host', '127.0.0.1:4780', ...pairs]
const from = (site: string, mode?: string): Record<string, string> => ({ 'sec-fetch-site': site, ...(mode === undefined ? {} : { 'sec-fetch-mode': mode }) })

describe('the function the proxy and preview share', () => {
  it.each([
    ['a request that says nothing of where it comes from', raw()],
    ['a request from the same origin, whatever its mode', raw('Sec-Fetch-Site', 'same-origin', 'Sec-Fetch-Mode', 'cors')],
    ['a request from the same site, whatever its mode', raw('Sec-Fetch-Site', 'same-site', 'Sec-Fetch-Mode', 'no-cors')],
    ['a request the person made, with no page behind it', raw('Sec-Fetch-Site', 'none', 'Sec-Fetch-Mode', 'navigate')],
    ['a page load that a link of another site starts', raw('Sec-Fetch-Site', 'cross-site', 'Sec-Fetch-Mode', 'navigate', 'Sec-Fetch-Dest', 'document')],
    ['a mode with no site', raw('Sec-Fetch-Mode', 'no-cors')]
  ])('answers %s', (_name, headers) => {
    expect(requestRefusal(headers, say)).toBeUndefined()
  })

  it.each([
    ['no-cors', raw('Sec-Fetch-Site', 'cross-site', 'Sec-Fetch-Mode', 'no-cors')],
    ['cors', raw('Sec-Fetch-Site', 'cross-site', 'Sec-Fetch-Mode', 'cors')],
    ['websocket', raw('Sec-Fetch-Site', 'cross-site', 'Sec-Fetch-Mode', 'websocket')],
    ['no-cors', raw('sec-fetch-site', 'Cross-Site', 'sec-fetch-mode', 'No-CORS')],
    ['', raw('Sec-Fetch-Site', 'cross-site')],
    ['navigate, no-cors', raw('Sec-Fetch-Site', 'cross-site', 'Sec-Fetch-Mode', 'navigate, no-cors')],
    ['no-cors', raw('Sec-Fetch-Site', 'same-site', 'Sec-Fetch-Site', 'cross-site', 'Sec-Fetch-Mode', 'no-cors')],
    ['navigate, no-cors', raw('Sec-Fetch-Site', 'cross-site', 'Sec-Fetch-Mode', 'navigate', 'Sec-Fetch-Mode', 'no-cors')]
  ])('refuses a request from another site whose mode is %j, once for each kind', (mode, headers) => {
    const refusal = requestRefusal(headers, say)
    expect(refusal?.sentence).toBe(`cross-site ${mode}`)
    expect(refusal?.key).toBe(`cross-site:${mode.toLowerCase()}`)
  })

  it('judges the host first: a request for another name is told so, whatever else it says', () => {
    expect(requestRefusal(['Host', 'evil.example', 'Sec-Fetch-Site', 'cross-site', 'Sec-Fetch-Mode', 'no-cors'], say)?.sentence).toBe('foreign evil.example')
  })
})

describe('who the browser says a request is from', () => {
  it.each([
    ['own', raw('Sec-Fetch-Site', 'same-origin')],
    ['own', raw('Sec-Fetch-Site', 'none')],
    ['own', raw('sec-fetch-site', 'None', 'Sec-Fetch-Site', 'same-origin')],
    ['near', raw('Sec-Fetch-Site', 'same-site')],
    ['near', raw()],
    ['near', raw('Sec-Fetch-Site', '')],
    ['near', raw('Sec-Fetch-Site', 'same-origin, same-site')],
    ['near', raw('Sec-Fetch-Site', 'something-new')],
    ['another', raw('Sec-Fetch-Site', 'cross-site')],
    ['another', raw('Sec-Fetch-Site', 'same-origin, cross-site')],
    ['another', raw('Sec-Fetch-Site', 'none', 'Sec-Fetch-Site', ' CROSS-SITE ')]
  ] as const)('is %s for %j', (asker, headers) => {
    expect(askerOf(headers)).toBe(asker)
    expect(fromAnotherSite(headers)).toBe(asker === 'another')
  })
})

describe('the proxy to the dev server', () => {
  it.each(['no-cors', 'cors'])('refuses a request from another site made with mode %s: 403 and one sentence, and nothing of the dev server, the manifest or a kept file', async (mode) => {
    const { proxy, dev, lines } = await front((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }).end(pageWith('x()')) })
    const kept = sources((await page(proxy.port)).text())[0] ?? ''
    const asked = dev.seen.length
    const sentence = words.devProxyCrossSite(mode)
    for (const path of ['/', '/x', '/.well-known/orivon.json', `/${kept}`]) {
      const got = await ask(proxy.port, path, { headers: from('cross-site', mode) })
      expect([got.status, got.headers['content-type'], got.headers['cache-control'], got.text()], path).toEqual([403, 'text/plain; charset=utf-8', 'no-store', sentence])
    }
    expect((await ask(proxy.port, '/', { method: 'HEAD', headers: from('cross-site', mode) })).body).toHaveLength(0)
    expect((await ask(proxy.port, '/x', { method: 'POST', body: 'a body', headers: from('cross-site', mode) })).status).toBe(403)
    expect(dev.seen).toHaveLength(asked)
    expect(lines).toEqual([sentence])
  })

  it('says it once for each mode, not at each request', async () => {
    const { proxy, lines } = await front((req, res) => { res.end('x') })
    for (const mode of ['no-cors', 'no-cors', 'cors', 'no-cors', 'cors']) await ask(proxy.port, '/', { headers: from('cross-site', mode) })
    expect(lines).toEqual([words.devProxyCrossSite('no-cors'), words.devProxyCrossSite('cors')])
  })

  it.each([
    ['a page load another site\'s link starts', { ...DOCUMENT, ...from('cross-site', 'navigate') }],
    ['a request of the same site', from('same-site', 'no-cors')],
    ['a request of the same origin', from('same-origin', 'cors')],
    ['a request the person made', from('none', 'navigate')],
    ['a request that says nothing of where it comes from', {}]
  ])('answers %s', async (_name, headers) => {
    const { proxy, dev } = await front((req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }).end('the dev server') })
    const got = await ask(proxy.port, '/x', { headers })
    expect([got.status, got.text()]).toEqual([200, 'the dev server'])
    expect(dev.seen).toHaveLength(1)
  })

  it('fits the page a link of another site opens, as it fits any page', async () => {
    const { proxy } = await front((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }).end(pageWith('x()')) })
    const got = await ask(proxy.port, '/', { headers: { ...DOCUMENT, ...from('cross-site', 'navigate') } })
    expect(got.headers['cache-control']).toBe('no-cache')
    expect(got.text()).toContain('<link rel="orivon-manifest"')
  })

  it('judges a WebSocket by its Origin alone: a page of the proxy\'s own origin that reaches it by another name is taken', async () => {
    const { proxy, upgraded } = await frontUpgrades(accepting(Buffer.alloc(0)))
    const opened = await open(proxy.port, '/', { Origin: `http://127.0.0.1:${String(proxy.port)}`, Host: `localhost:${String(proxy.port)}`, ...from('cross-site', 'websocket') })
    expect('socket' in opened && opened.status).toBe(101)
    expect((await upgraded(0)).url).toBe('/')
  })
})

describe('preview', () => {
  const headersOf = (site: string, mode?: string): Record<string, string> => from(site, mode)

  it.each(['no-cors', 'cors'])('refuses a request from another site made with mode %s: 403 and the sentence, and not one byte of a file', async (mode) => {
    const root = previewCopy()
    const started = await start(root)
    const port = started.at?.port as number
    for (const path of ['/', '/app.js', '/.well-known/orivon.json', '/missing.js']) {
      const reply = await previewAsk(port, path, { headers: headersOf('cross-site', mode) })
      expect(reply.status, path).toBe(403)
      expect(text(reply), path).toBe(words.previewCrossSite(mode))
      expect(reply.headers['content-type']).toBe('text/plain; charset=utf-8')
      expect(reply.body.includes(bytesOf(root, 'site', 'app.js')), path).toBe(false)
    }
    expect((await previewAsk(port, '/app.js', { method: 'HEAD', headers: headersOf('cross-site', mode) })).body).toHaveLength(0)
    expect(started.out.at(-1)).toBe(words.previewRequest('HEAD', '/app.js', 403, undefined, words.previewCrossSite(mode)))
    await started.stop()
  })

  it.each([
    ['a page load another site\'s link starts', { 'sec-fetch-dest': 'document', ...from('cross-site', 'navigate') }],
    ['a request of the same site', from('same-site', 'no-cors')],
    ['a request of the same origin', from('same-origin', 'cors')],
    ['a request the person made', from('none', 'navigate')],
    ['a request that says nothing of where it comes from', {}]
  ])('answers %s', async (_name, headers) => {
    const root = previewCopy()
    const started = await start(root)
    const reply = await previewAsk(started.at?.port as number, '/app.js', { headers })
    expect(reply.status).toBe(200)
    expect(reply.body.equals(bytesOf(root, 'site', 'app.js'))).toBe(true)
    await started.stop()
  })
})
