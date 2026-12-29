// What `dev` says after ten seconds without an answer, by what it is waiting for, and the address its wait found the dev server at:
// the proxy goes there first. Each spec fires the ten seconds by hand.
import { request } from 'node:http'
import { describe, expect, it } from 'vitest'
import * as words from '../src/words.ts'
import { fakeCommand, fakeProject, handClock, hasIpv6Loopback, serve, start, unusedPort } from './dev-site-support.ts'

const IPV6 = await hasIpv6Loopback()
const DOCUMENT = { 'sec-fetch-dest': 'document', accept: 'text/html,application/xhtml+xml,*/*;q=0.8' }
const URL_OF = (port: number): string => `http://localhost:${String(port)}`

/** One GET to the proxy as a browser sends it, the whole answer read. */
function page (port: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const sent = request({ host: '127.0.0.1', port, path: '/', headers: DOCUMENT, agent: false }, (reply) => {
      const chunks: Buffer[] = []
      reply.on('data', (chunk: Buffer) => chunks.push(chunk))
      reply.on('end', () => { resolve(Buffer.concat(chunks).toString('utf8')) })
      reply.on('error', reject)
    })
    sent.on('error', reject)
    sent.end()
  })
}

describe('dev after ten seconds without an answer, with the command it started still running', () => {
  it('says once that it waits for that command to listen at start.url, and names start.url only as what to change when the command serves elsewhere', async () => {
    const dev = await unusedPort()
    const clock = handClock()
    const command = fakeCommand(dev, '--no-listen')
    const started = await start(fakeProject(dev, '--no-listen'), [], { clock })
    await clock.armed()
    expect(clock.asked).toEqual([10000])
    expect(started.out).toEqual([words.devStarting(command), ...words.startOwnCommand('site')])
    clock.fire()
    const said = words.devWaitingForCommand(command, URL_OF(dev))
    await started.line((line) => line === said)
    clock.fire()
    expect(started.out).toEqual([words.devStarting(command), ...words.startOwnCommand('site'), said])
    expect(said).toContain(`start.command ${JSON.stringify(command)} to listen at ${URL_OF(dev)}`)
    expect(said).toContain('still running')
    expect(said).toContain('set start.url in orivon.json to that address')
    expect(said).not.toContain('start.url must name where it does')
    expect(said).not.toContain('names that address')
    expect(started.out.filter((line) => line.startsWith('Still waiting'))).toHaveLength(1)
    await started.stop()
  })

  it('says nothing when the command ended before the ten seconds were up: what it says then is that the command ended', async () => {
    const dev = await unusedPort()
    const clock = handClock()
    const started = await start(fakeProject(dev, '--exit-code 3'), [], { clock })
    expect(await started.done).toBe(3)
    clock.fire()
    expect(started.out.some((line) => line.startsWith('Still waiting'))).toBe(false)
    expect(started.out.at(-3)).toContain('exited with 3 before anything answered')
  })

  it('says nothing when the command listens before the ten seconds are up', async () => {
    const dev = await unusedPort()
    const clock = handClock()
    const started = await start(fakeProject(dev), [], { clock })
    await started.line((line) => line.startsWith('Web3site ready'))
    clock.fire()
    expect(started.out.some((line) => line.startsWith('Still waiting'))).toBe(false)
    await started.stop()
  })
})

describe('dev, once its wait has found the dev server', () => {
  describe.skipIf(!IPV6)('sends a new connection first to the address where it was found (skipped where this computer has no ::1)', () => {
    it.each(['::1', '127.0.0.1'] as const)('so a program on the other family at the same port, started after the wait, is not asked: the dev server on %s', async (family) => {
      const dev = await unusedPort()
      const started = await start(fakeProject(dev, '--host', family))
      await started.line((line) => line.startsWith('Web3site ready'))
      await serve(dev, family === '::1' ? '127.0.0.1' : '::1')
      const text = await page(started.port as number)
      expect(text).toContain('<title>Dev</title>')
      await started.stop()
    })
  })
})
