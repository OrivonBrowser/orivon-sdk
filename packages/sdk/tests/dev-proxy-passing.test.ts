// What the proxy cannot pass on, or passes on whole: an answer whose status line the proxy cannot write to the browser is a 502 on
// every path and the process lives on, and a request that comes with a body framed by `Transfer-Encoding` reaches the dev server
// framed, so no byte of its body can be read there as a second request.
import { describe, expect, it } from 'vitest'
import { MAX_HELD_BYTES } from '../src/dev/proxy-fit.ts'
import * as words from '../src/words.ts'
import { ask, DOCUMENT, exchange, front } from './dev-proxy-support.ts'
import type { Answer } from './dev-proxy-support.ts'

/** An answer written to the socket as bytes, so the reason phrase and the status are whatever a spec says and no `ServerResponse` refuses them; the connection ends with it. */
const written = (status: string, size: number): Answer => (req) => {
  const socket = req.socket
  socket.on('error', () => undefined)
  socket.write(`HTTP/1.1 ${status}\r\nContent-Type: text/html\r\nContent-Length: ${String(size)}\r\nConnection: close\r\n\r\n`)
  let sent = 0
  const pump = (): void => {
    while (sent < size) {
      const part = Math.min(64 * 1024, size - sent)
      sent += part
      if (!socket.write(Buffer.alloc(part, 0x61))) { socket.once('drain', pump); return }
    }
    socket.end()
  }
  pump()
}

describe('an answer whose status line the proxy cannot write', () => {
  it.each([
    ['a page', '200 \x01OK', 1024, 'ERR_INVALID_CHAR', 200],
    ['a page past what the proxy holds', '200 \x01OK', MAX_HELD_BYTES + 4096, 'ERR_INVALID_CHAR', 200],
    ['a page past what the proxy holds, with a DEL in the reason phrase', '200 O\x7fK', MAX_HELD_BYTES + 4096, 'ERR_INVALID_CHAR', 200],
    ['an answer that is not a page', '099 Odd', 16, 'ERR_HTTP_INVALID_STATUS_CODE', 99]
  ])('is a 502 for %s that says what happened, and the next request is answered', async (_name, status, size, code, number) => {
    const { proxy, dev, lines } = await front((req, res, seen) => {
      if (req.url === '/next') res.end('next')
      else written(status, size)(req, res, seen)
    })
    const where = `127.0.0.1:${String(dev.port)}`
    const got = await ask(proxy.port, '/odd', { headers: DOCUMENT })
    expect(got.status).toBe(502)
    expect(got.text()).toBe(words.devProxyUnwritable(where, number, code))
    const next = await ask(proxy.port, '/next')
    expect([next.status, next.text()]).toEqual([200, 'next'])
    expect(dev.seen.map((one) => one.url)).toEqual(['/odd', '/next'])
    expect(lines.filter((line) => line.includes('did not answer') || line.includes('answers again'))).toEqual([])
    expect(lines).toEqual([words.devProxyUnwritable(where, number, code)])
  })

  it('says it once for a status and a code, however many answers are refused, and never marks the dev server as one that did not answer', async () => {
    const { proxy, dev, lines } = await front((req, res, seen) => { written('200 \x01OK', 16)(req, res, seen) })
    for (let n = 0; n < 3; n += 1) expect((await ask(proxy.port, `/odd-${String(n)}`, { headers: DOCUMENT })).status).toBe(502)
    expect(lines).toEqual([words.devProxyUnwritable(`127.0.0.1:${String(dev.port)}`, 200, 'ERR_INVALID_CHAR')])
  })
})

describe('a request that comes with Transfer-Encoding', () => {
  const smuggled = 'GET /smuggled HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n'
  const body = `${smuggled.length.toString(16)}\r\n${smuggled}\r\n0\r\n\r\n`

  it.each(['GET', 'HEAD', 'DELETE', 'OPTIONS', 'POST'])('reaches the dev server on a %s framed: its body is the body, and not a second request', async (method) => {
    const bodies: string[] = []
    const { proxy, dev } = await front((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => { bodies.push(Buffer.concat(chunks).toString()); res.end('seen') })
    })
    const reply = await exchange(proxy.port, `${method} /echo HTTP/1.1\r\nHost: 127.0.0.1:${String(proxy.port)}\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n${body}`)
    expect(reply).toMatch(/^HTTP\/1\.1 200 /)
    expect(dev.seen.map((one) => one.url)).toEqual(['/echo'])
    expect(dev.seen[0]?.headers['transfer-encoding']).toBe('chunked')
    expect(bodies).toEqual([smuggled])
  })
})
