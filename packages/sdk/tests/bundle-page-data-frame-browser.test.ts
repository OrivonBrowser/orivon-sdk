// What a real browser gives the frame `fitPage` writes for a `data:` one, served as `preview` answers (`requestRefusal`) with the policy Orivon serves a
// site's pages with: the script runs, and the frame has no origin: nothing of the page that holds it, and no storage. The page stands in for a granted site
// by holding a `window.orivon` of its own. Skipped without a driver: `ORIVON_GATE_DRIVER` names a `playwright-core` folder (`packages/site/tests`).
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { requestRefusal } from '../src/host-guard.ts'
import { DRIVER_FOUND, ENGINES_RUN, SKIPPED, driver, family } from '../../site/tests/browser/driver.ts'

const POLICY = "default-src 'self'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; frame-src 'self' data: blob:"
const PROBE = `const reach = (read) => { try { return String(read()) } catch (error) { return error.name } }
addEventListener('message', (event) => {
  if (event.data === 'leave') { location.href = './other.html'; return }
  parent.postMessage({ origin: self.origin, orivon: reach(() => parent.orivon), document: reach(() => parent.document.title), storage: reach(() => localStorage.getItem('kept')),
    own: reach(() => self.orivon), cookie: reach(() => document.cookie), referrer: document.referrer, ran: new Function(event.data)() }, '*')
})`
const HOST = `window.orivon = 'the grants'; localStorage.setItem('kept', 'the app data'); document.cookie = 'kept=1'
window.got = []; window.loads = 0
addEventListener('message', (event) => got.push({ origin: event.origin, ...event.data }))
const frame = document.getElementById('f')
frame.addEventListener('load', () => { loads += 1; frame.contentWindow.postMessage('return 1 + 1', '*') })`
// A page of the site, which the frame can move itself to; it says what origin it was given there. Its script has a name the server lets a frame of no origin have.
const OTHER = '<!doctype html><script src="./frame.000000000000.js" referrerpolicy="no-referrer"></script>'
const OTHER_JS = "parent.postMessage({ moved: self.origin }, '*')"

const files = new Map<string, string>([['host.js', HOST], ['other.html', OTHER], ['frame.000000000000.js', OTHER_JS]])
/** The frame the case is about, as FreeTube writes its own: a policy of its own that lets in the script by its hash alone. */
const CASES: Record<string, string> = {
  plain: '',
  sandboxed: ' sandbox="allow-scripts allow-same-origin"',
  policed: ' sandbox="allow-scripts" csp="default-src \'none\'; script-src \'sha512-AAAA\' \'unsafe-eval\'"'
}
for (const [name, attributes] of Object.entries(CASES)) {
  const page = `<!doctype html><title>the host</title><iframe id="f" src="data:text/html,${encodeURIComponent(`<!doctype html><script>${PROBE}</script>`)}"${attributes}></iframe><script src="./host.js"></script>`
  const fitted = fitPage(page, `${name}.html`)
  files.set(`${name}.html`, fitted.text)
  for (const file of fitted.files) files.set(file.path, file.text)
}

describe.skipIf(!DRIVER_FOUND)(`the moved data: frame in a browser${DRIVER_FOUND ? '' : ` (${SKIPPED})`}`, () => {
  let server: Server
  let port = 0
  const refused: string[] = []
  beforeAll(async () => {
    server = createServer((req, res) => {
      const refusal = requestRefusal(req.rawHeaders, { foreign: (host) => host, none: 'no host', crossSite: (mode) => mode }, req)
      const body = files.get((req.url ?? '/').slice(1))
      if (refusal !== undefined) refused.push(req.url ?? '')
      if (refusal !== undefined || body === undefined) { res.writeHead(refusal === undefined ? 404 : 403).end(); return }
      res.writeHead(200, { 'content-type': (req.url ?? '').endsWith('.js') ? 'text/javascript' : 'text/html', 'content-security-policy': POLICY }).end(body)
    })
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
    port = (server.address() as { port: number }).port
  })
  afterAll(() => { server.close() })

  for (const engine of ENGINES_RUN) {
    it.each(Object.keys(CASES))(`runs the script and gives the frame nothing of the page, with %s attributes, in ${engine}`, async (name) => {
      const browser = await (await driver())[family(engine)].launch({ headless: true })
      try {
        const page = await browser.newPage()
        await page.goto(`http://127.0.0.1:${String(port)}/${name}.html`)
        await page.waitForFunction('window.got.length > 0', undefined, { polling: 100 })
        expect(await page.evaluate('window.got[0]')).toEqual({ origin: 'null', orivon: 'SecurityError', document: 'SecurityError', storage: 'SecurityError', own: 'undefined', cookie: 'SecurityError', referrer: '', ran: 2 })
        expect(await page.evaluate('window.loads')).toBe(1)
        // A page of the site that the frame moves to is held by the same sandbox. Under a `csp` attribute the browser refuses that page, as it did.
        if (name === 'policed') return
        await page.evaluate("document.getElementById('f').contentWindow.postMessage('leave', '*')")
        await page.waitForFunction('window.got.some((one) => "moved" in one)', undefined, { polling: 100 })
        expect(await page.evaluate('window.got.find((one) => "moved" in one).moved')).toBe('null')
        expect(refused.filter((url) => url.includes('frame.'))).toEqual([])
      } finally {
        await browser.close()
      }
    })
  }
})
