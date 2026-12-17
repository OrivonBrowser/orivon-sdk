// A dev server that is a process of its own answers a posted body before it has read it, and closes the connection, as a real one does for a body
// that is too large. Where its answer lands, between the proxy's last read of the connection and the proxy's next write, is up to the other
// process and not to the proxy, so a round reads the dev server's 413 or the proxy's 502, and these specs hold nothing of how often each. They hold what
// the proxy says whichever a round reads: the 502 and the line name a connection that closed while the body was sent and never say that the dev
// server did not answer, and none of it is a stop of the dev server. The same specs with the dev server in the specs' own process are
// dev-proxy-early.test.ts, where the 413 always reaches the browser.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { startDevProxy } from '../src/dev/proxy.ts'
import { MOST_UNREACHED } from '../src/dev/proxy-log.ts'
import * as words from '../src/words.ts'
import { ask, DOCUMENT, later, postBody } from './dev-proxy-support.ts'
import type { Reply } from './dev-proxy-support.ts'

const CHILD = fileURLToPath(new URL('./dev-proxy-early-child.ts', import.meta.url))
const OWN_PAGE = 'Sec-Fetch-Site: same-origin\r\nSec-Fetch-Mode: navigate\r\n'
const BODY = 8 * 1024 * 1024
const STOP = /did not answer|answers again/

/** The proxy in front of a dev server that is a process of its own, which answers a POST as `how` says (see dev-proxy-early-child.ts); what the proxy printed. */
async function fronted (how: string): Promise<{ port: number, lines: string[], told: string[] }> {
  const child = spawn(process.execPath, [CHILD, how], { stdio: ['pipe', 'pipe', 'inherit'] })
  later(async () => {
    if (child.exitCode !== null || child.signalCode !== null) return
    const ended = new Promise<void>((done) => { child.once('exit', () => { done() }) })
    child.kill('SIGKILL')
    await ended
  })
  const devPort = await new Promise<number>((done, fail) => {
    child.once('error', fail)
    child.once('exit', () => { fail(new Error('the stand-in dev server ended before it listened')) })
    child.stdout.once('data', (chunk: Buffer) => { done(Number(/^port (\d+)/.exec(chunk.toString('utf8'))?.[1])) })
  })
  const lines: string[] = []
  const proxy = await startDevProxy({ upstream: new URL(`http://127.0.0.1:${String(devPort)}`), port: 0, manifest: () => undefined, log: (line) => lines.push(line) })
  later(proxy.close)
  /** What the browser and the log are told of a connection that closed, for each code it can end in. */
  const told = ['EPIPE', 'ECONNRESET'].map((code) => words.devProxyClosedWhileSending(`127.0.0.1:${String(devPort)}`, code))
  return { port: proxy.port, lines, told }
}

async function rounds (port: number, count: number): Promise<Reply[]> {
  const got: Reply[] = []
  for (let round = 0; round < count; round += 1) got.push(await postBody(port, OWN_PAGE, BODY))
  return got
}

// A server that closes a connection while a body is still coming resets it, and Windows then drops what the other end received and had not read
// yet: there the proxy's 502 is lost on the way to the browser, as any Node server's answer is (dev-proxy-early.test.ts).
describe.skipIf(process.platform === 'win32')('a dev server of its own that answers a posted body before it has read it, and closes the connection', () => {
  it.each(['node', 'fin-close', 'reset'])('(%s): a round reads the 413 as the dev server gave it or a 502 that says the connection closed, and no round is a stop of the dev server', async (how) => {
    const { port, lines, told } = await fronted(how)
    const got = await rounds(port, 15)
    expect((await ask(port, '/', { headers: { ...DOCUMENT, 'sec-fetch-site': 'same-origin' } })).text()).toBe('ok')
    expect(lines.filter((line) => STOP.test(line))).toEqual([])
    for (const line of lines) expect(told).toContain(line)
    expect(new Set(lines).size).toBe(lines.length)
    for (const reply of got) {
      if (reply.status === 413) expect(reply.text).toBe('too large')
      else {
        expect(reply.status).toBe(502)
        expect(told).toContain(reply.text)
      }
    }
  })

  it('that gives no answer: the 502 and one line say the connection closed while the body was sent, whatever the number of rounds, and the dev server is no stop', async () => {
    const { port, lines, told } = await fronted('vanish')
    const got = await rounds(port, MOST_UNREACHED + 2)
    expect((await ask(port, '/', { headers: { ...DOCUMENT, 'sec-fetch-site': 'same-origin' } })).text()).toBe('ok')
    expect(lines.filter((line) => STOP.test(line))).toEqual([])
    expect(lines.length).toBeGreaterThanOrEqual(1)
    expect(lines.length).toBeLessThanOrEqual(told.length)
    for (const line of lines) expect(told).toContain(line)
    expect(new Set(lines).size).toBe(lines.length)
    for (const reply of got) {
      expect(reply.status).toBe(502)
      expect(told).toContain(reply.text)
    }
  })
})
