// Waiting for the address of a dev server: it answers when something accepts a connection there (`localhost` in either family),
// it keeps trying while nothing does, it says once after the time the clock was asked for, and it ends when it is told to.
import { describe, expect, it } from 'vitest'
import { waitForAddress } from '../src/dev/wait.ts'
import { handClock, hasIpv6Loopback, serve, unusedPort } from './dev-site-support.ts'

const IPV6 = await hasIpv6Loopback()
const never = new AbortController().signal

describe('waitForAddress', () => {
  it('answers when something already accepts a connection there, and never says it waits', async () => {
    const port = await unusedPort()
    await serve(port)
    const clock = handClock()
    const noticed: number[] = []
    expect(await waitForAddress(new URL(`http://localhost:${String(port)}`), { signal: never, clock, onNotice: () => noticed.push(1) })).toBe('answered')
    clock.fire()
    expect(noticed).toEqual([])
  })

  it('keeps trying while nothing listens, asks the clock for ten seconds, says so once, and answers when something starts', async () => {
    const port = await unusedPort()
    const clock = handClock()
    const noticed: number[] = []
    const waiting = waitForAddress(new URL(`http://127.0.0.1:${String(port)}`), { signal: never, clock, onNotice: () => noticed.push(1) })
    await clock.armed()
    expect(clock.asked).toEqual([10000])
    clock.fire()
    expect(noticed).toEqual([1])
    await serve(port)
    expect(await waiting).toBe('answered')
    clock.fire()
    expect(noticed).toEqual([1])
  })

  it('ends when it is told to, with no more attempts and no notice', async () => {
    const port = await unusedPort()
    const clock = handClock()
    const stop = new AbortController()
    const noticed: number[] = []
    const waiting = waitForAddress(new URL(`http://127.0.0.1:${String(port)}`), { signal: stop.signal, clock, onNotice: () => noticed.push(1) })
    await clock.armed()
    stop.abort()
    expect(await waiting).toBe('aborted')
    clock.fire()
    expect(noticed).toEqual([])
  })

  it('ends at once when it is already told to', async () => {
    const stop = new AbortController()
    stop.abort()
    expect(await waitForAddress(new URL(`http://127.0.0.1:${String(await unusedPort())}`), { signal: stop.signal, clock: handClock(), onNotice: () => undefined })).toBe('aborted')
  })

  it.skipIf(!IPV6)('reaches a server on ::1 only through localhost (skipped where this computer has no ::1)', async () => {
    const port = await unusedPort()
    await serve(port, '::1')
    expect(await waitForAddress(new URL(`http://localhost:${String(port)}`), { signal: never, clock: handClock(), onNotice: () => undefined })).toBe('answered')
  })

  it('says which address accepted, once, and not before something does', async () => {
    const port = await unusedPort()
    const clock = handClock()
    const found: string[] = []
    const waiting = waitForAddress(new URL(`http://localhost:${String(port)}`), { signal: never, clock, onNotice: () => undefined, onFound: (address) => found.push(address) })
    await clock.armed()
    expect(found).toEqual([])
    await serve(port)
    expect(await waiting).toBe('answered')
    expect(found).toEqual(['127.0.0.1'])
  })

  it.skipIf(!IPV6)('says ::1 when a server on ::1 only accepted, through localhost (skipped where this computer has no ::1)', async () => {
    const port = await unusedPort()
    await serve(port, '::1')
    const found: string[] = []
    expect(await waitForAddress(new URL(`http://localhost:${String(port)}`), { signal: never, clock: handClock(), onNotice: () => undefined, onFound: (address) => found.push(address) })).toBe('answered')
    expect(found).toEqual(['::1'])
  })

  it('says no address when it is told to stop before something accepts', async () => {
    const port = await unusedPort()
    const clock = handClock()
    const stop = new AbortController()
    const found: string[] = []
    const waiting = waitForAddress(new URL(`http://127.0.0.1:${String(port)}`), { signal: stop.signal, clock, onNotice: () => undefined, onFound: (address) => found.push(address) })
    await clock.armed()
    stop.abort()
    expect(await waiting).toBe('aborted')
    expect(found).toEqual([])
  })
})
