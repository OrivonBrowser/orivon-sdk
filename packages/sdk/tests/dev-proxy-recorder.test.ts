// A page of the dev server that holds a handler for an event a resource fires by itself (a load, an error): it is fitted with the recorder file and the
// handlers file, and the proxy answers both with a JavaScript type, as it answers the files of every fitted page, and never forwards them.
import { describe, expect, it } from 'vitest'
import { recorderFile } from '../src/bundle/page-recorder.ts'
import { fitPage } from '../src/bundle/page.ts'
import { ask, front, page, sources } from './dev-proxy-support.ts'

const HTML = { 'content-type': 'text/html; charset=utf-8' }
const PAGE = '<!doctype html><html><head><title>t</title></head><body><img src="a.png" onerror="this.src=\'b.png\'"><button onclick="go()">x</button></body></html>'

describe('a page of the dev server with an image that has a fallback', () => {
  it('names the recorder before the handlers file, as build does, and answers both itself with the files fitPage made', async () => {
    const { dev, proxy } = await front((req, res) => { res.writeHead(200, HTML).end(PAGE) })
    const fitted = fitPage(PAGE, 'index.html', { form: 'relative' })
    const got = await page(proxy.port)
    expect(got.text()).toBe(fitted.text)
    const names = sources(got.text())
    expect(names).toEqual(fitted.files.map((file) => file.path))
    expect(names[0]).toMatch(/^index\.recorder\.[0-9a-f]{12}\.js$/)
    expect(names[1]).toMatch(/^index\.handlers\.[0-9a-f]{12}\.js$/)
    for (const [at, name] of names.entries()) {
      const file = await ask(proxy.port, `/${name}`, { headers: { accept: '*/*' } })
      expect(file.status).toBe(200)
      expect(file.headers['content-type']).toBe('text/javascript; charset=utf-8')
      expect(file.headers['cache-control']).toBe('no-store')
      expect(file.text()).toBe(at === 0 ? recorderFile() : fitted.files[1]?.text)
    }
    expect(dev.seen.map((row) => row.url).filter((url) => /\.(?:recorder|handlers)\./.test(url))).toEqual([])
  })

  it('names the recorder file of a page that is asked for at a route two folders deep, beside the page\'s own path', async () => {
    const { proxy } = await front((req, res) => { res.writeHead(200, HTML).end(PAGE) })
    const names = sources((await page(proxy.port, '/docs/guide/page')).text())
    expect(names[0]).toMatch(/^page\.recorder\.[0-9a-f]{12}\.js$/)
    const file = await ask(proxy.port, `/docs/guide/${names[0] ?? ''}`, { headers: { accept: '*/*' } })
    expect(file.text()).toBe(recorderFile())
  })
})
