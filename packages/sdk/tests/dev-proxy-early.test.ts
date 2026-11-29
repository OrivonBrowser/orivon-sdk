// An answer the dev server gives before it has read a posted body (a 413 for a body that is too large) reaches the browser as the dev server gave
// it, whoever asked and however large the body, and is no stop of the dev server; a request with a body is never sent again; a connection that
// breaks while the body is sent, with no answer on it, is still the stop it was. And what another site's page loads does not push out the
// files of the pages the developer opened.
import type { ServerResponse } from 'node:http'
import { connect } from 'node:net'
import { describe, expect, it } from 'vitest'
import { MAX_FOREIGN_FILES } from '../src/dev/proxy-store.ts'
import * as words from '../src/words.ts'
import { ask, DOCUMENT, front, sources } from './dev-proxy-support.ts'

const SIZE = 32 * 1024 * 1024
const SITES: [string, string][] = [
  ['the developer\'s own page', 'Sec-Fetch-Site: same-origin\r\nSec-Fetch-Mode: navigate\r\n'],
  ['the developer, from the address bar', 'Sec-Fetch-Site: none\r\nSec-Fetch-Mode: navigate\r\n'],
  ['a page on another port of this computer', 'Sec-Fetch-Site: same-site\r\nSec-Fetch-Mode: navigate\r\n'],
  ['a client that sends no fetch metadata', ''],
  ['a page of another site', 'Sec-Fetch-Site: cross-site\r\nSec-Fetch-Mode: navigate\r\n']
]

interface Reply {
  status: number
  text: string
}

/**
 * A POST of `size` bytes, sent as a client does that goes on sending while it reads: the answer read to the end, a connection closed under it taken
 * for no error. The client never closes its own side: a server that sees that closes the connection before it answers.
 */
function postBody (port: number, site: string, size = SIZE): Promise<Reply> {
  return new Promise((done) => {
    const socket = connect(port, '127.0.0.1')
    const got: Buffer[] = []
    socket.on('data', (chunk) => got.push(chunk))
    socket.on('error', () => undefined)
    socket.on('close', () => {
      const text = Buffer.concat(got).toString('latin1')
      done({ status: Number(/^HTTP\/1\.1 (\d+)/.exec(text)?.[1] ?? 0), text: text.split('\r\n\r\n').slice(1).join('\r\n\r\n') })
    })
    socket.write(`POST /api/upload HTTP/1.1\r\nHost: 127.0.0.1:${String(port)}\r\n${site}Content-Type: application/x-www-form-urlencoded\r\nContent-Length: ${String(size)}\r\nConnection: close\r\n\r\n`)
    socket.write(Buffer.alloc(size, 0x61))
  })
}

/** The dev server's answer, with its length written, so the client reads the text as it is. */
function reply (res: ServerResponse, status: number, text: string, close = false): void {
  res.writeHead(status, { 'content-type': 'text/plain', 'content-length': String(Buffer.byteLength(text)), ...(close ? { connection: 'close' } : {}) }).end(text)
}

describe('an answer the dev server gives before it has read a posted body', () => {
  it.each(SITES)('reaches the browser as the dev server gave it, for %s, round after round, with no line and no second send', async (_name, site) => {
    const { proxy, lines, dev } = await front((req, res) => {
      if (req.method === 'POST') reply(res, 413, 'too large', true)
      else reply(res, 200, 'ok')
    })
    for (let round = 0; round < 4; round += 1) {
      expect(await postBody(proxy.port, site)).toEqual({ status: 413, text: 'too large' })
      expect((await ask(proxy.port, '/', { headers: { ...DOCUMENT, 'sec-fetch-site': 'same-origin' } })).text()).toBe('ok')
    }
    expect(lines).toEqual([])
    expect(dev.seen.filter((one) => one.method === 'POST')).toHaveLength(4)
  })

  it('reaches the browser when the dev server read some of the body first, and the answer is as the dev server gave it', async () => {
    const { proxy, lines, dev } = await front((req, res) => {
      let read = 0
      req.on('data', (chunk: Buffer) => {
        read += chunk.length
        if (read > 1024 * 1024 && !res.headersSent) reply(res, 413, 'too large after 1 MiB', true)
      })
    })
    expect(await postBody(proxy.port, SITES[0]?.[1] as string)).toEqual({ status: 413, text: 'too large after 1 MiB' })
    expect(lines).toEqual([])
    expect(dev.seen).toHaveLength(1)
  })

  it('does not change a body the dev server reads: a large body it accepts arrives whole, and its answer is the browser\'s', async () => {
    let received = 0
    const { proxy, lines } = await front((req, res) => {
      req.on('data', (chunk: Buffer) => { received += chunk.length })
      req.on('end', () => { reply(res, 201, `read ${String(received)}`) })
    })
    expect(await postBody(proxy.port, SITES[0]?.[1] as string)).toEqual({ status: 201, text: `read ${String(SIZE)}` })
    expect(lines).toEqual([])
  })
})

describe('a connection to the dev server that breaks while a body is sent, with no answer on it', () => {
  const BREAKS = /^the dev server at 127\.0\.0\.1:\d+ did not answer: (ECONNRESET|EPIPE)$/

  it('is a stop, said once for the developer: the browser gets the proxy\'s 502, and the body is never sent again', async () => {
    const { proxy, lines, dev } = await front((req, res) => {
      if (req.method === 'POST') req.once('data', () => { req.socket.destroy() })
      else reply(res, 200, 'ok')
    })
    const got = await postBody(proxy.port, SITES[0]?.[1] as string)
    expect(got.status).toBe(502)
    expect(got.text).toMatch(/^the dev server at 127\.0\.0\.1:\d+ did not answer: (ECONNRESET|EPIPE)$/)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(BREAKS)
    expect(dev.seen.filter((one) => one.method === 'POST')).toHaveLength(1)
    await ask(proxy.port, '/', { headers: { ...DOCUMENT, 'sec-fetch-site': 'same-origin' } })
    expect(lines).toEqual([lines[0], words.devProxyAnswers(`127.0.0.1:${String(dev.port)}`)])
  })

  it('is a stop for the browser and a quiet one for another site\'s page, as every request of its own is', async () => {
    const { proxy, lines } = await front((req, res) => {
      if (req.method === 'POST') req.once('data', () => { req.socket.destroy() })
      else reply(res, 200, 'ok')
    })
    expect((await postBody(proxy.port, SITES[4]?.[1] as string)).status).toBe(502)
    expect(lines).toEqual([])
  })
})

describe('the files of the pages the developer opened', () => {
  const PAGE = '<!doctype html><html><head><title>t</title></head><body><button onclick="go()">x</button></body></html>'
  const HTML = { 'content-type': 'text/html; charset=utf-8' }
  const OWN_PAGE = { ...DOCUMENT, 'sec-fetch-site': 'none', 'sec-fetch-mode': 'navigate' }
  const FROM_ANOTHER_SITE = { ...DOCUMENT, 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'iframe' }
  const SCRIPT = { 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'script' }
  const typeOf = async (port: number, file: string): Promise<string> => String((await ask(port, `/${file}`, { headers: SCRIPT })).headers['content-type'])

  it('are answered after 520 navigations that another site\'s page started, which are more pages than the proxy keeps files for', async () => {
    const { proxy } = await front((req, res) => { res.writeHead(200, HTML).end(PAGE) })
    const [early, handlers, ...rest] = sources((await ask(proxy.port, '/app', { headers: OWN_PAGE })).text())
    expect(early).toMatch(/^app\.early\.[0-9a-f]{12}\.js$/)
    expect(handlers).toMatch(/^app\.handlers\.[0-9a-f]{12}\.js$/)
    expect(rest).toEqual([])
    for (const file of [early, handlers] as string[]) expect(await typeOf(proxy.port, file)).toMatch(/^text\/javascript/)
    for (let first = 0; first < 520; first += 20) {
      await Promise.all(Array.from({ length: 20 }, (_, at) => ask(proxy.port, `/evict-${String(first + at)}`, { headers: FROM_ANOTHER_SITE })))
    }
    for (const file of [early, handlers] as string[]) expect(await typeOf(proxy.port, file)).toMatch(/^text\/javascript/)
  })

  it('are not the only ones kept: the file of a page another site\'s page opened is answered while it is kept, the newest ones, and past its own small bound the oldest is the dev server\'s again', async () => {
    const { proxy } = await front((req, res) => { res.writeHead(200, HTML).end(PAGE) })
    const files: string[] = []
    for (let at = 0; at < MAX_FOREIGN_FILES + 8; at += 1) {
      files.push(sources((await ask(proxy.port, `/other-${String(at)}`, { headers: FROM_ANOTHER_SITE })).text())[0] as string)
    }
    expect(await typeOf(proxy.port, files.at(-1) as string)).toMatch(/^text\/javascript/)
    expect(await typeOf(proxy.port, files[0] as string)).toMatch(/^text\/html/)
  })
})
