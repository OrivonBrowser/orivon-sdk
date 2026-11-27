// An upgrade (the hot-reload WebSocket) is piped raw at the proxy's own port: the request line and every header as the browser wrote
// them, then the bytes both ways with nothing read, so the 101, the subprotocol, the frames and the closing are the dev server's own.
import { STATUS_CODES } from 'node:http'
import type { IncomingMessage } from 'node:http'
import { connect } from 'node:net'
import type { Socket } from 'node:net'
import type { Duplex } from 'node:stream'
import * as words from '../words.ts'
import type { Upstream } from './proxy-upstream.ts'

export interface Reach {
  /** `at` is the address the dev server answered at, when the connection knows it. */
  answered: (at?: string) => void
  failed: (code: string) => void
}

/** The code of a connection error: a connection that tried several addresses reports them as a list, with the last one's code on it. */
export function codeOf (error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? (error as { code?: unknown }).code : undefined
  return typeof code === 'string' ? code : error instanceof Error ? error.name : String(error)
}

/** A plain answer written to a socket that speaks HTTP and will be closed after it. */
export function plainAnswer (status: number, text: string): string {
  return `HTTP/1.1 ${String(status)} ${STATUS_CODES[status] ?? ''}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${String(Buffer.byteLength(text))}\r\nConnection: close\r\n\r\n${text}`
}

/** An upgrade refused: the browser is told why in one plain answer, and no connection to the dev server is made. */
export function refuseUpgrade (browser: Duplex, sentence: string): void {
  browser.on('error', () => undefined)
  browser.once('finish', () => { browser.destroy() })
  browser.end(plainAnswer(403, sentence))
}

/** Ends what was written, then closes: what is still being sent is not lost to the close. */
function endGently (socket: Duplex): void {
  if (socket.destroyed) return
  if (socket.writableFinished) {
    socket.destroy()
    return
  }
  socket.once('finish', () => { socket.destroy() })
  socket.end()
}

export function pipeUpgrade (req: IncomingMessage, browser: Duplex, head: Buffer, to: Upstream, reach: Reach, hold: (socket: Duplex) => void): void {
  const upstream: Socket = connect({ ...to.connecting(), noDelay: true })
  hold(browser)
  hold(upstream)
  let connected = false
  const destroyBoth = (): void => { browser.destroy(); upstream.destroy() }
  browser.on('error', destroyBoth)
  browser.on('close', () => {
    if (connected) endGently(upstream)
    else upstream.destroy()
  })
  upstream.on('close', () => { endGently(browser) })
  upstream.on('error', (error) => {
    if (connected) {
      destroyBoth()
      return
    }
    const code = codeOf(error)
    reach.failed(code)
    if (browser.writable) browser.end(plainAnswer(502, words.devProxyUnreached(to.target.label, code)))
    upstream.destroy()
  })
  upstream.on('connect', () => {
    connected = true
    reach.answered(upstream.remoteAddress)
    const lines = [`${req.method ?? 'GET'} ${req.url ?? '/'} HTTP/${req.httpVersion}`]
    for (let at = 0; at + 1 < req.rawHeaders.length; at += 2) lines.push(`${req.rawHeaders[at] ?? ''}: ${req.rawHeaders[at + 1] ?? ''}`)
    upstream.write(`${lines.join('\r\n')}\r\n\r\n`)
    if (head.length > 0) upstream.write(head)
    browser.pipe(upstream)
    upstream.pipe(browser)
  })
}
