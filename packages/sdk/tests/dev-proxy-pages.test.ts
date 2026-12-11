// The one place a project changes the pages the proxy fits: the page hook. A page the proxy fitted is handed to it with its path and
// goes out as the hook gives it back; the files the hook names are answered by the proxy, kept for whoever asked for the page under
// the same bound as the files of a fitted page; a hook that throws leaves the page as the proxy fitted it, and says why. A hook whose
// pages change without an edit the dev server sees has the proxy answer the reload stream, one event each time it says they changed.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { startDevProxy } from '../src/dev/proxy.ts'
import type { PageHook } from '../src/dev/proxy.ts'
import { MAX_FOREIGN_BYTES } from '../src/dev/proxy-store.ts'
import { RELOAD_EVENTS } from '../src/dev/proxy-reload.ts'
import * as words from '../src/words.ts'
import { DOCUMENT, MANIFEST, ask, fake, later, page } from './dev-proxy-support.ts'
import type { Answer } from './dev-proxy-support.ts'

const HTML = { 'content-type': 'text/html; charset=utf-8' }
const PAGE = '<!doctype html><html><head><title>t</title><script src="/app.js"></script></head><body></body></html>'
const serves = (text: string): Answer => (req, res) => {
  if ((req.url ?? '').startsWith('/app.js')) res.writeHead(200, { 'content-type': 'text/javascript' }).end('window.app = true')
  else res.writeHead(200, HTML).end(text)
}

/** A proxy in front of a dev server that answers `answer`, with `pages` as its hook. */
async function hooked (answer: Answer, pages: PageHook): Promise<{ port: number, lines: string[], close: () => Promise<void> }> {
  const dev = await fake(answer)
  const lines: string[] = []
  const proxy = await startDevProxy({ upstream: new URL(`http://127.0.0.1:${String(dev.port)}`), port: 0, manifest: () => MANIFEST, log: (line) => lines.push(line), pages })
  later(proxy.close)
  return { port: proxy.port, lines, close: proxy.close }
}

/** A hook that puts a tag of its own in the head of every page and names one file for it, and keeps what it was given. */
function tagging (file = 'own/hooked.js', text = 'window.hooked = true'): PageHook & { given: { text: string, path: string }[] } {
  const given: { text: string, path: string }[] = []
  return {
    given,
    change (page, path) {
      given.push({ text: page, path })
      return { text: page.replace('<head>', `<head><script src="/${file}"></script>`), files: [{ path: file, text }], findings: [] }
    }
  }
}

/** The events of the stream at `path` through `port`, as they come: the next one each time it is called. */
async function events (port: number, path = `/${RELOAD_EVENTS}`, headers: Record<string, string> = {}): Promise<{ status: number, type: string | null, next: () => Promise<string>, close: () => void }> {
  const stop = new AbortController()
  const answer = await fetch(`http://127.0.0.1:${String(port)}${path}`, { signal: stop.signal, headers })
  const reader = answer.body?.getReader()
  let held = ''
  const decoder = new TextDecoder()
  later(async () => { stop.abort() })
  return {
    status: answer.status,
    type: answer.headers.get('content-type'),
    next: async () => {
      for (;;) {
        const end = held.indexOf('\n\n')
        if (end >= 0) {
          const event = held.slice(0, end)
          held = held.slice(end + 2)
          return event
        }
        const read = await reader?.read()
        if (read === undefined || read.done) throw new Error(`the stream ended with ${JSON.stringify(held)} unread`)
        held += decoder.decode(read.value, { stream: true })
      }
    },
    close: () => { stop.abort() }
  }
}

describe('the page hook of the proxy', () => {
  it('is handed each page the proxy fitted, with its path from the site\'s root, and the browser gets the page it gives back', async () => {
    const hook = tagging()
    const { port } = await hooked(serves(PAGE), hook)
    const got = await page(port, '/notes/')
    expect(hook.given).toEqual([{ text: fitPage(PAGE, 'notes/index.html', { form: 'relative' }).text, path: 'notes/index.html' }])
    expect(got.text()).toContain('<head><script src="/own/hooked.js"></script>')
    expect(Number(got.headers['content-length'])).toBe(got.body.length)
  })

  it('has the proxy answer the files the hook names, as it answers the files of a fitted page', async () => {
    const { port } = await hooked(serves(PAGE), tagging())
    expect((await ask(port, '/own/hooked.js')).status, 'no page named it yet: the dev server answers').toBe(200)
    await page(port, '/')
    const file = await ask(port, '/own/hooked.js')
    expect(file.text()).toBe('window.hooked = true')
    expect(file.headers['content-type']).toBe('text/javascript; charset=utf-8')
  })

  it('keeps the files the hook names for a page of another site apart, so they cannot push out the developer\'s own', async () => {
    const big = 'x'.repeat(MAX_FOREIGN_BYTES)
    let count = 0
    const hook: PageHook = {
      change (text) {
        count += 1
        return { text, files: [{ path: `own/file-${String(count)}.js`, text: count === 1 ? 'mine' : big }], findings: [] }
      }
    }
    const { port } = await hooked(serves(PAGE), hook)
    await page(port, '/', { 'sec-fetch-site': 'none', 'sec-fetch-mode': 'navigate' })
    for (let at = 0; at < 6; at += 1) await page(port, '/', { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate' })
    expect((await ask(port, '/own/file-1.js')).text()).toBe('mine')
    expect((await ask(port, '/own/file-2.js')).text(), 'the files of another site\'s pages are held to their own bound').not.toBe(big)
    expect((await ask(port, '/own/file-7.js')).text(), 'the files of the page just given are kept').toBe(big)
  })

  it('leaves the page as the proxy fitted it when the hook throws, and says why for the page', async () => {
    const { port, lines } = await hooked(serves(PAGE), { change: () => { throw new Error('the hook broke') } })
    const got = await page(port, '/')
    expect(got.status).toBe(200)
    expect(got.text()).toBe(fitPage(PAGE, 'index.html', { form: 'relative' }).text)
    expect(lines).toEqual([words.findingLine({ level: 'warning', file: '/', what: words.devProxyFitFailed('the hook broke') })])
  })

  it('says the findings the hook gives for a page, as the proxy says its own', async () => {
    const { port, lines } = await hooked(serves(PAGE), { change: (text, path) => ({ text, files: [], findings: [{ level: 'problem', file: path, what: 'cannot be held' }] }) })
    await page(port, '/a/')
    expect(lines).toEqual([words.findingLine({ level: 'problem', file: '/a/', what: 'cannot be held' })])
  })

  it('is not handed what is no whole page: a script, or a page the dev server did not answer with success', async () => {
    const hook = tagging()
    const { port } = await hooked((req, res) => { res.writeHead(req.url === '/gone/' ? 404 : 200, req.url === '/app.js' ? { 'content-type': 'text/javascript' } : HTML).end(PAGE) }, hook)
    await ask(port, '/app.js')
    await page(port, '/gone/')
    expect(hook.given).toEqual([])
  })
})

describe('the reload stream of a hook whose pages change without an edit the dev server sees', () => {
  it('names what the pages are made from first, and something else each time the hook says they changed', async () => {
    let changed: () => void = () => undefined
    const { port } = await hooked(serves(PAGE), { change: (text) => ({ text, files: [], findings: [] }), watch: (call) => { changed = call; return () => undefined } })
    const stream = await events(port)
    expect([stream.status, stream.type]).toEqual([200, 'text/event-stream'])
    const first = await stream.next()
    expect(first).toMatch(/^data: \S+$/)
    changed()
    const second = await stream.next()
    expect(second).toMatch(/^data: \S+$/)
    expect(second).not.toBe(first)
  })

  it('stops listening to the hook when the proxy closes, and ends every stream', async () => {
    let stopped = 0
    const { port, close } = await hooked(serves(PAGE), { change: (text) => ({ text, files: [], findings: [] }), watch: () => () => { stopped += 1 } })
    const stream = await events(port)
    await stream.next()
    await close()
    expect(stopped).toBe(1)
    await expect(stream.next()).rejects.toThrow()
  })

  it('is the dev server\'s address like any other for a hook that has no reload, and with no hook', async () => {
    const asked: string[] = []
    const answer: Answer = (req, res) => { asked.push(req.url ?? ''); res.writeHead(404, { 'content-type': 'text/plain' }).end('none') }
    const { port } = await hooked(answer, tagging())
    expect((await ask(port, `/${RELOAD_EVENTS}`)).status).toBe(404)
    const dev = await fake(answer)
    const proxy = await startDevProxy({ upstream: new URL(`http://127.0.0.1:${String(dev.port)}`), port: 0, manifest: () => MANIFEST })
    later(proxy.close)
    expect((await ask(proxy.port, `/${RELOAD_EVENTS}`)).status).toBe(404)
    expect(asked).toEqual([`/${RELOAD_EVENTS}`, `/${RELOAD_EVENTS}`])
  })

  it('is opened for no page of another site', async () => {
    const asked: string[] = []
    const answer: Answer = (req, res) => { asked.push(req.url ?? ''); res.writeHead(404, { 'content-type': 'text/plain' }).end('none') }
    const { port } = await hooked(answer, { change: (text) => ({ text, files: [], findings: [] }), watch: () => () => undefined })
    const opened = await ask(port, `/${RELOAD_EVENTS}`, { headers: { ...DOCUMENT, 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate' } })
    expect(opened.status).toBe(404)
    expect(asked).toEqual([`/${RELOAD_EVENTS}`])
  })
})
