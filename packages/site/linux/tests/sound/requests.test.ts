// How much a stream asks its client for at a time: more where many streams play, since each request costs a crossing.
import { describe, expect, it } from 'vitest'
import { Playback, type Events } from '../../src/sound/server/playback.ts'
import { consumed, H, queued } from '../../src/sound/ring.ts'

const UNSET = 0xffffffff

/** The bytes asked for as the reader takes 5 ms at a time, `streams` streams playing. */
function requests (streams: number): number[] {
  const asked: number[] = []
  const events: Events = { request: n => { asked.push(n) }, started: () => {}, underflow: () => {}, overflow: () => {}, drained: () => {} }
  const stream = new Playback({ format: 3, channels: 2, rate: 48000 }, [1, 2],
    { maxlength: UNSET, tlength: 48000, prebuf: UNSET, minreq: UNSET, adjustLatency: false, earlyRequests: false },
    false, [0x10000, 0x10000], false, 0.02, events)
  stream.write(new Uint8Array(stream.firstRequest()))
  stream.update(0.02, streams)
  for (let i = 0; i < 100; i++) {
    consumed(stream.ring, 240)
    const before = asked.length
    stream.update(0.02, streams)
    if (asked.length > before) stream.write(new Uint8Array(asked.at(-1)!))
  }
  return asked
}

describe('requests', () => {
  it('are of minreq for one stream', () => {
    expect(Math.max(...requests(1))).toBeLessThan(2 * 3840)
  })
  it('are three times larger or more for sixteen, never over a quarter of the buffer', () => {
    const asked = requests(16)
    expect(Math.min(...asked)).toBeGreaterThanOrEqual(3 * 3840)
    expect(Math.max(...asked)).toBeLessThanOrEqual(48000 / 4 + 960)
  })
  it('of a stream that ran dry among many go on until it has enough to start again', () => {
    let owed = 0
    const events: Events = { request: n => { owed += n }, started: () => {}, underflow: () => {}, overflow: () => {}, drained: () => {} }
    const stream = new Playback({ format: 3, channels: 2, rate: 48000 }, [1, 2],
      { maxlength: UNSET, tlength: UNSET, prebuf: UNSET, minreq: UNSET, adjustLatency: false, earlyRequests: false },
      false, [0x10000, 0x10000], false, 0.02, events)
    stream.write(new Uint8Array(stream.firstRequest()))
    stream.update(0.02, 64)
    // The program answers nothing until all is played.
    while (queued(stream.ring) > 0) { consumed(stream.ring, 240); stream.update(0.02, 64) }
    Atomics.add(stream.ring.head, H.dry, 1)
    stream.update(0.02, 64)
    for (let i = 0; i < 3; i++) { stream.write(new Uint8Array(owed)); owed = 0; stream.update(0.02, 64) }
    expect(stream.playing).toBe(true)
  })
  it('of a client held up grow, so that one that adds up the totals libpulse tells it writes little too much', () => {
    // As SDL counts: libpulse calls it with all that is asked for and not written, and it adds that to what it had.
    let total = 0, counted = 0, slack = 0
    const events: Events = { request: n => { total += n; counted += total }, started: () => {}, underflow: () => { slack = 4800 * 4 }, overflow: () => {}, drained: () => {} }
    const stream = new Playback({ format: 3, channels: 2, rate: 48000 }, [1, 2],
      { maxlength: UNSET, tlength: 4096, prebuf: UNSET, minreq: UNSET, adjustLatency: true, earlyRequests: false },
      false, [0x10000, 0x10000], false, 0.02, events)
    stream.write(new Uint8Array(stream.firstRequest()))
    // Runs dry a few times first, for which the stream is given more room.
    for (let times = 0; times < 4; times++) {
      stream.update(0.02)
      while (queued(stream.ring) > 0) { consumed(stream.ring, Math.min(240, queued(stream.ring))); stream.update(0.02) }
      Atomics.add(stream.ring.head, H.dry, 1)
      stream.update(0.02)
      if (times < 3) { stream.write(new Uint8Array(total)); total = 0; counted = 0 }
    }
    expect(slack).toBeGreaterThan(0)
    expect(total).toBeGreaterThanOrEqual(slack)
    expect(counted).toBeLessThan(3 * total)
  })
})
