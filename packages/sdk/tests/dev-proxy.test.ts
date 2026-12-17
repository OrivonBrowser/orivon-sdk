// The proxy in front of a project's dev server: a page is fitted as `build` fits it, its files and the manifest are the proxy's own,
// and every other answer goes through as it came. Each spec starts a fake dev server and the proxy on loopback and closes both.
import { request } from 'node:http'
import { brotliCompressSync, deflateSync, gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { hint, warning } from '../src/findings.ts'
import * as words from '../src/words.ts'
import { MAX_FILES } from '../src/dev/proxy-store.ts'
import { ask, DOCUMENT, front, gate, keepingAgent, MANIFEST, page, pageWith, sources } from './dev-proxy-support.ts'

const CLASSIC = 'window.classic = 1'
const MODULE = 'window.moduleRan = 2'
const FULL = `<!doctype html><html><head><title>t</title></head><body><button onclick="go()">go</button><script>${CLASSIC}</script><script type="module">${MODULE}</script></body></html>`
const HTML = { 'content-type': 'text/html; charset=utf-8' }

describe('a page of the dev server', () => {
  it('is fitted as build fits it: an inline classic script, an inline module and an onclick become files the proxy answers with a JavaScript type, and a second load names the same paths', async () => {
    const { dev, proxy } = await front((req, res) => { res.writeHead(200, HTML).end(FULL) })
    const fitted = fitPage(FULL, 'index.html')
    const first = await page(proxy.port)
    expect(first.status).toBe(200)
    expect(first.text()).toBe(fitted.text)
    const names = sources(first.text())
    expect([...names].sort()).toEqual(fitted.files.map((file) => file.path).sort())
    expect(names.map((name) => /(?:^|[./])(early|inline)\./.exec(name)?.[1])).toEqual(['early', 'inline', 'inline'])
    for (const file of fitted.files) {
      const got = await ask(proxy.port, `/${file.path}`, { headers: { accept: '*/*' } })
      expect(got.status).toBe(200)
      expect(got.headers['content-type']).toBe('text/javascript; charset=utf-8')
      expect(got.headers['cache-control']).toBe('no-store')
      expect(got.headers['content-length']).toBe(String(Buffer.byteLength(file.text)))
      expect(got.text()).toBe(file.text)
      expect(dev.seen.map((row) => row.url)).not.toContain(`/${file.path}`)
    }
    expect(sources((await page(proxy.port)).text())).toEqual(names)
  })

  it('is passed on with the bytes it came in when a build already fitted it, since the marker of a moved handler is no attribute of code: nothing moves, no file is made', async () => {
    const built = fitPage(FULL, 'index.html', { form: 'relative' })
    expect(built.text).toMatch(/ onorivon="[0-9a-f]{16}"/)
    const { proxy } = await front((_req, res) => { res.writeHead(200, HTML).end(built.text) })
    const got = await page(proxy.port)
    expect(got.status).toBe(200)
    expect(got.text()).toBe(built.text)
  })

  it('is asked for with no compression and no validator, whichever of the four tells a browser is opening a page', async () => {
    const { dev, proxy } = await front((req, res) => { res.writeHead(200, HTML).end(pageWith('x()')) })
    const revalidating = { 'accept-encoding': 'gzip, br', 'if-none-match': '"v1"', 'if-modified-since': 'Wed, 21 Oct 2015 07:28:00 GMT', range: 'bytes=0-9', 'if-range': '"v1"' }
    const openings: Record<string, string>[] = [{ 'sec-fetch-dest': 'document' }, { 'sec-fetch-dest': 'iframe' }, { 'sec-fetch-dest': 'frame' }, { accept: 'text/html,*/*;q=0.8' }]
    for (const opening of openings) {
      const got = await ask(proxy.port, '/', { headers: { ...opening, ...revalidating } })
      expect(got.status).toBe(200)
      expect(got.text()).toBe(fitPage(pageWith('x()'), 'index.html').text)
      const seen = dev.seen.at(-1)
      expect(seen?.headers['accept-encoding']).toBe('identity')
      for (const name of ['if-none-match', 'if-modified-since', 'range', 'if-range']) expect(seen?.headers[name]).toBeUndefined()
    }
  })

  it('keeps the revalidation and the compression a request that is no page asks for, and passes the answer to it as it came', async () => {
    const { dev, proxy } = await front((req, res) => { res.writeHead(304, { etag: '"v1"' }).end() })
    const asked = { 'sec-fetch-dest': 'script', accept: '*/*', 'accept-encoding': 'gzip', 'if-none-match': '"v1"' }
    const got = await ask(proxy.port, '/main.js', { headers: asked })
    expect(got.status).toBe(304)
    expect(dev.seen[0]?.headers['accept-encoding']).toBe('gzip')
    expect(dev.seen[0]?.headers['if-none-match']).toBe('"v1"')
  })

  it('has its own headers: the validators and the length of the upstream page go, no-cache and the length of the fitted one come, and the rest stays', async () => {
    const { proxy } = await front((req, res) => {
      res.writeHead(200, [
        'Content-Type', 'text/html; charset=utf-8', 'ETag', '"v1"', 'Last-Modified', 'Wed, 21 Oct 2015 07:28:00 GMT', 'Cache-Control', 'max-age=3600', 'Vary', 'Accept-Encoding',
        'Content-Security-Policy-Report-Only', "default-src 'self'", 'X-Dev-Server', 'yes', 'Set-Cookie', 'a=1', 'Set-Cookie', 'b=2'
      ]).end(pageWith('x()'))
    })
    const got = await page(proxy.port)
    expect(got.headers['etag']).toBeUndefined()
    expect(got.headers['last-modified']).toBeUndefined()
    expect(got.headers['content-encoding']).toBeUndefined()
    expect(got.headers['cache-control']).toBe('no-cache')
    expect(got.headers['content-length']).toBe(String(got.body.length))
    expect(got.headers['content-type']).toBe('text/html; charset=utf-8')
    expect(got.headers['vary']).toBe('Accept-Encoding')
    expect(got.headers['content-security-policy-report-only']).toBe("default-src 'self'")
    expect(got.headers['x-dev-server']).toBe('yes')
    expect(got.headers['set-cookie']).toEqual(['a=1', 'b=2'])
    expect(got.text()).toBe(fitPage(pageWith('x()'), 'index.html').text)
  })

  it.each([
    ['gzip', gzipSync], ['deflate', deflateSync], ['br', brotliCompressSync]
  ])('comes %s-compressed although identity was asked: it is decoded, fitted, and sent with its own length and no encoding', async (encoding, compress) => {
    const { dev, proxy } = await front((req, res) => { res.writeHead(200, { ...HTML, 'content-encoding': encoding }).end(compress(FULL)) })
    const got = await page(proxy.port)
    expect(dev.seen[0]?.headers['accept-encoding']).toBe('identity')
    expect(got.status).toBe(200)
    expect(got.headers['content-encoding']).toBeUndefined()
    expect(got.headers['content-length']).toBe(String(got.body.length))
    expect(got.text()).toBe(fitPage(FULL, 'index.html').text)
  })

  it('is fitted when a script asks for it with no mention of HTML, since what is HTML is what the answer says', async () => {
    const { proxy } = await front((req, res) => { res.writeHead(200, { 'content-type': 'TEXT/HTML', 'content-encoding': 'gzip' }).end(gzipSync(FULL)) })
    const got = await ask(proxy.port, '/fragment', { headers: { accept: '*/*', 'accept-encoding': 'gzip' } })
    expect(got.text()).toBe(fitPage(FULL, 'fragment').text)
    expect(got.headers['content-encoding']).toBeUndefined()
  })

  it('keeps a byte order mark where it was', async () => {
    const { proxy } = await front((req, res) => { res.writeHead(200, HTML).end(`\ufeff${pageWith('x()')}`) })
    const got = await page(proxy.port)
    expect(got.text()).toBe(fitPage(`\ufeff${pageWith('x()')}`, 'index.html').text)
    expect(got.text().startsWith('\ufeff')).toBe(true)
  })

  it('is fitted at the path asked: a folder, a page with no extension, a query, an address written with escapes or badly', async () => {
    const { proxy } = await front((req, res) => { res.writeHead(200, HTML).end(pageWith('x()')) })
    expect((await page(proxy.port, '/docs/')).text()).toBe(fitPage(pageWith('x()'), 'docs/index.html').text)
    expect((await page(proxy.port, '/about?tab=2')).text()).toBe(fitPage(pageWith('x()'), 'about').text)
    expect((await page(proxy.port, '/a%20b/c')).text()).toBe(fitPage(pageWith('x()'), 'a b/c').text)
    expect((await page(proxy.port, '/bad%zz/c')).text()).toBe(fitPage(pageWith('x()'), 'bad%zz/c').text)
  })

  it.each([
    ['a missing page', 404, 'GET', HTML],
    ['a partial answer', 206, 'GET', { ...HTML, 'content-range': 'bytes 0-9/99' }],
    ['an answer to a POST', 200, 'POST', HTML],
    ['an answer to a HEAD', 200, 'HEAD', HTML],
    ['text that is no HTML', 200, 'GET', { 'content-type': 'text/plain' }]
  ])('is left as it came when it is %s', async (name, status, method, headers) => {
    const text = pageWith('x()')
    const { proxy } = await front((req, res) => { res.writeHead(status, { ...headers, 'content-length': String(Buffer.byteLength(text)) }).end(text) })
    const got = await ask(proxy.port, '/', { method, headers: DOCUMENT })
    expect(got.status).toBe(status)
    expect(got.headers['content-length']).toBe(String(Buffer.byteLength(text)))
    expect(got.headers['cache-control']).toBeUndefined()
    expect(got.text()).toBe(method === 'HEAD' ? '' : text)
  })

  it('is left as it came when it has no body', async () => {
    const { proxy } = await front((req, res) => { res.writeHead(204, HTML).end() })
    const got = await ask(proxy.port, '/', { headers: DOCUMENT })
    expect([got.status, got.body.length, got.headers['cache-control']]).toEqual([204, 0, undefined])
  })

  it('is sent as it came, with a line saying so, when it is not UTF-8, when its compression is not one the proxy decodes and when its compression is broken', async () => {
    const latin = Buffer.concat([Buffer.from('<html><head></head><body><script>a()</script>caf'), Buffer.from([0xe9]), Buffer.from('</body></html>')])
    const broken = Buffer.from('this is not gzip')
    const answers = new Map<string, [Record<string, string>, Buffer]>([
      ['/latin', [HTML, latin]], ['/zstd', [{ ...HTML, 'content-encoding': 'zstd' }, broken]], ['/gzip', [{ ...HTML, 'content-encoding': 'gzip' }, broken]]
    ])
    const { proxy, lines } = await front((req, res) => {
      const [headers, body] = answers.get(req.url ?? '') ?? [{}, Buffer.alloc(0)]
      res.writeHead(200, headers).end(body)
    })
    for (const [path, [headers, body]] of answers) {
      const got = await page(proxy.port, path)
      expect(got.body.equals(body), path).toBe(true)
      expect(got.headers['content-encoding']).toBe(headers['content-encoding'])
      expect(got.headers['cache-control']).toBeUndefined()
      await page(proxy.port, path)
    }
    expect(lines).toEqual([
      words.findingLine(warning('/latin', words.pageNotUtf8)),
      words.findingLine(warning('/zstd', words.devProxyEncodingUnknown('zstd'))),
      words.findingLine(warning('/gzip', words.devProxyDecodeFailed('gzip')))
    ])
  })

  it('is sent as written when it cannot be fitted, and its warning is logged once for the page and not at every load', async () => {
    const outside = '<!doctype html><html><head><base href="https://cdn.example.com/"></head><body><script>a()</script></body></html>'
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(req.url === '/' ? outside : pageWith('run(document.currentScript.src)')) })
    for (let load = 0; load < 3; load += 1) expect((await page(proxy.port)).text()).toBe(outside)
    expect(lines).toEqual([words.findingLine(warning('/', words.pageBaseOutside(1, 'https://cdn.example.com/')))])
    for (let load = 0; load < 2; load += 1) await page(proxy.port, '/one')
    await page(proxy.port, '/two')
    expect(lines.slice(1)).toEqual([words.findingLine(hint('/one', words.pageCurrentScript(1))), words.findingLine(hint('/two', words.pageCurrentScript(1)))])
  })
})

describe('the files of fitted pages', () => {
  it('are one more path at each load of a page that differs every time, the older ones still answer, and past the cap the oldest is gone while the newest page\'s all answer', async () => {
    let load = 0
    const { dev, proxy } = await front((req, res) => {
      if (req.url !== '/') { res.writeHead(404, { 'content-type': 'text/plain' }).end('not here'); return }
      load += 1
      res.writeHead(200, HTML).end(pageWith(`self.__request = "${String(load)}"`))
    })
    const agent = keepingAgent()
    const named: string[] = []
    for (let n = 0; n < 3; n += 1) named.push(...sources((await ask(proxy.port, '/', { headers: DOCUMENT, agent })).text()))
    expect(new Set(named).size).toBe(3)
    for (const name of named) expect((await ask(proxy.port, `/${name}`, { agent })).status).toBe(200)
    for (let n = 3; n < MAX_FILES + 5; n += 1) named.push(...sources((await ask(proxy.port, '/', { headers: DOCUMENT, agent })).text()))
    expect(named).toHaveLength(MAX_FILES + 5)
    const gone = named.slice(0, 5)
    const kept = named.slice(5)
    for (const name of gone) {
      const before = dev.seen.length
      expect((await ask(proxy.port, `/${name}`, { agent })).status, name).toBe(404)
      expect(dev.seen.length).toBe(before + 1)
    }
    for (const name of [kept[0], kept[1], kept.at(-1)]) expect((await ask(proxy.port, `/${name ?? ''}`, { agent })).status, name).toBe(200)
  })

  it('stay while a page names them again, however many others come after', async () => {
    let load = 0
    const { proxy } = await front((req, res) => {
      if (req.url === '/') { res.writeHead(200, HTML).end(pageWith('constant()')); return }
      load += 1
      res.writeHead(200, HTML).end(pageWith(`self.__request = "${String(load)}"`))
    })
    const agent = keepingAgent()
    const constant = sources((await ask(proxy.port, '/', { headers: DOCUMENT, agent })).text())
    for (let n = 0; n < MAX_FILES + 20; n += 1) {
      await ask(proxy.port, '/varying', { headers: DOCUMENT, agent })
      if (n % 100 === 99) await ask(proxy.port, '/', { headers: DOCUMENT, agent })
    }
    expect((await ask(proxy.port, `/${constant[0] ?? ''}`, { agent })).status).toBe(200)
  })

  it('answer GET and HEAD, and a path that was never kept goes to the dev server', async () => {
    const { dev, proxy } = await front((req, res) => {
      if (req.url === '/') res.writeHead(200, HTML).end(pageWith('x()'))
      else res.writeHead(404, { 'content-type': 'text/plain' }).end('the dev server')
    })
    const name = sources((await page(proxy.port)).text())[0] ?? ''
    const head = await ask(proxy.port, `/${name}`, { method: 'HEAD' })
    expect(head.status).toBe(200)
    expect(head.headers['content-type']).toBe('text/javascript; charset=utf-8')
    expect(head.headers['content-length']).toBe(String(Buffer.byteLength('x()')))
    expect(head.body).toHaveLength(0)
    const other = await ask(proxy.port, '/index.inline.0123456789ab.js')
    expect([other.status, other.text()]).toEqual([404, 'the dev server'])
    expect(dev.seen.map((row) => row.url)).toContain('/index.inline.0123456789ab.js')
    const posted = await ask(proxy.port, `/${name}`, { method: 'POST', body: 'x' })
    expect(posted.text()).toBe('the dev server')
  })
})

describe('the manifest', () => {
  it('is answered from manifest() at every request, never by the dev server, and changes when it changes', async () => {
    let current: Buffer | undefined = MANIFEST
    const { dev, proxy } = await front((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }).end('the dev server') }, () => current)
    const first = await ask(proxy.port, '/.well-known/orivon.json')
    expect([first.status, first.headers['content-type'], first.headers['cache-control']]).toEqual([200, 'application/json; charset=utf-8', 'no-store'])
    expect(first.body.equals(MANIFEST)).toBe(true)
    expect(first.headers['content-length']).toBe(String(MANIFEST.length))
    current = Buffer.from('{"changed":true}')
    expect((await ask(proxy.port, '/.well-known/orivon.json?x=1')).text()).toBe('{"changed":true}')
    const head = await ask(proxy.port, '/.well-known/orivon.json', { method: 'HEAD' })
    expect([head.status, head.headers['content-length'], head.body.length]).toEqual([200, '16', 0])
    expect(dev.seen).toEqual([])
  })

  it('is a 404 with a sentence when manifest() has none, and a 500 when it throws', async () => {
    let current: () => Buffer | undefined = () => undefined
    const { proxy } = await front((req, res) => { res.end('the dev server') }, () => current())
    const missing = await ask(proxy.port, '/.well-known/orivon.json')
    expect([missing.status, missing.text()]).toEqual([404, words.devProxyNoManifest])
    current = () => { throw new Error('EACCES') }
    const failed = await ask(proxy.port, '/.well-known/orivon.json')
    expect([failed.status, failed.text()]).toEqual([500, words.devProxyManifestFailed('EACCES')])
  })
})

describe('what is not a page', () => {
  it('goes through byte for byte with its status line, its header names as written and a duplicated Set-Cookie twice, an image and a script included', async () => {
    const image = Buffer.from(Array.from({ length: 4096 }, (_, index) => (index * 7) % 256))
    const script = gzipSync('export const x = 1')
    const { proxy } = await front((req, res) => {
      if (req.url === '/logo.png') res.writeHead(200, { 'content-type': 'image/png' }).end(image)
      else res.writeHead(418, 'Kettle', ['Content-Type', 'text/javascript', 'Content-Encoding', 'gzip', 'X-Odd-Case', 'one', 'Set-Cookie', 'a=1', 'Set-Cookie', 'b=2']).end(script)
    })
    const png = await ask(proxy.port, '/logo.png')
    expect(png.body.equals(image)).toBe(true)
    const got = await ask(proxy.port, '/main.js', { headers: { 'accept-encoding': 'gzip' } })
    expect([got.status, got.message]).toEqual([418, 'Kettle'])
    expect(got.body.equals(script)).toBe(true)
    expect(got.headers['content-encoding']).toBe('gzip')
    expect(got.rawHeaders).toContain('X-Odd-Case')
    expect(got.rawHeaders.filter((name) => name === 'Set-Cookie')).toHaveLength(2)
    expect(got.headers['set-cookie']).toEqual(['a=1', 'b=2'])
  })

  it('is streamed: the first piece of an answer that has not ended is with the browser before the dev server is done', async () => {
    const done = gate()
    const { proxy } = await front((req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: one\n\n')
      void done.open.then(() => { res.end('data: two\n\n') })
    })
    const text = await new Promise<string>((finish, fail) => {
      request({ host: '127.0.0.1', port: proxy.port, path: '/events', agent: false }, (res) => {
        let held = ''
        res.on('data', (chunk: Buffer) => {
          held += chunk.toString('utf8')
          if (held === 'data: one\n\n') done.release()
        })
        res.on('end', () => { finish(held) })
        res.on('error', fail)
      }).on('error', fail).end()
    })
    expect(text).toBe('data: one\n\ndata: two\n\n')
  })

  it('is streamed while it never ends, and the dev server is let go when the browser leaves', async () => {
    const left = gate()
    const first = gate()
    const { proxy } = await front((req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: one\n\n')
      first.release()
      res.on('close', () => { left.release() })
    })
    const asked = request({ host: '127.0.0.1', port: proxy.port, path: '/events', agent: false })
    const heard = new Promise<string>((done, fail) => {
      asked.on('response', (res) => { res.once('data', (chunk: Buffer) => { done(chunk.toString('utf8')) }) })
      asked.on('error', fail)
    })
    asked.end()
    expect(await heard).toBe('data: one\n\n')
    await first.open
    asked.destroy()
    await left.open
  })

  it('carries a body to the dev server whole, the larger ones chunked, and what it answers back', async () => {
    const { proxy, dev } = await front((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => { res.writeHead(201, { 'content-type': 'application/octet-stream' }).end(Buffer.concat(chunks)) })
    })
    const body = Buffer.from(Array.from({ length: 1 << 20 }, (_, index) => (index * 13) % 251))
    const got = await ask(proxy.port, '/upload', { method: 'POST', body, headers: { 'content-type': 'application/octet-stream' } })
    expect(got.status).toBe(201)
    expect(got.body.equals(body)).toBe(true)
    expect(dev.seen).toHaveLength(1)
  })
})

describe('the headers of a request', () => {
  it('reach the dev server as sent: Host and Origin untouched, names as written, and the hop-by-hop ones not at all', async () => {
    const { proxy, dev } = await front((req, res) => { res.writeHead(200, HTML).end(pageWith('x()')) })
    await page(proxy.port, '/', { Host: 'LocalHost:4780', Origin: 'http://localhost:4780', 'X-Mixed-Case': 'AbC', Cookie: 'a=1', TE: 'trailers', 'Keep-Alive': 'timeout=5', 'Proxy-Authorization': 'Basic eA==' })
    const raw = dev.seen[0]?.rawHeaders ?? []
    expect(raw).toContain('X-Mixed-Case')
    expect(dev.seen[0]?.headers).toMatchObject({ host: 'LocalHost:4780', origin: 'http://localhost:4780', cookie: 'a=1', 'x-mixed-case': 'AbC' })
    for (const name of ['te', 'keep-alive', 'proxy-authorization']) expect(dev.seen[0]?.headers[name], name).toBeUndefined()
  })

  it('keep the Host the browser sent when it is the proxy\'s own address', async () => {
    const { proxy, dev } = await front((req, res) => { res.end('x') })
    await ask(proxy.port, '/x')
    expect(dev.seen[0]?.headers.host).toBe(`127.0.0.1:${String(proxy.port)}`)
  })
})
