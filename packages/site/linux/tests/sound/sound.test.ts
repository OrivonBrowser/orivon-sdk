import { describe, it, expect, vi } from 'vitest'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRing, queued, H, FLAG } from '../../src/sound/ring.ts'
import { mixVoice } from '../../src/sound/mix.ts'
import { decode, encode, matrix, WIDTH } from '../../src/sound/server/formats.ts'
import { Frames, frame } from '../../src/sound/server/framing.ts'
import { Reader, Writer, props } from '../../src/sound/server/tagstruct.ts'
import { Playback, fixAttr } from '../../src/sound/server/playback.ts'
import { NONE, ProtocolError } from '../../src/sound/server/protocol.ts'
import { stand } from './stand.ts'
import { SoundServer } from '../../src/sound/server/server.ts'

const stereo = { format: 3, channels: 2, rate: 48000 }
const any = 0xffffffff

describe('the protocol', () => {
  it('reads what it writes', () => {
    const w = new Writer().u32(7).string('a').string(null).spec(stereo).map([1, 2]).cvolume([1, 2]).proplist(props({ k: 'v' })).bool(true).s64(-3)
    const r = new Reader(w.done())
    expect([r.u32(), r.string(), r.string(), r.spec(), r.map(), r.cvolume(), [...r.proplist().keys()], r.bool(), r.s64(), r.done])
      .toEqual([7, 'a', null, stereo, [1, 2], [1, 2], ['k'], true, -3, true])
  })

  it('refuses a message that is cut, of another type or too long', () => {
    expect(() => new Reader(new Uint8Array([0x4c, 0, 0])).u32()).toThrow(ProtocolError)
    expect(() => new Reader(new Writer().string('x').done()).u32()).toThrow(ProtocolError)
    expect(() => new Reader(new Uint8Array([0x74, 65, 65])).string()).toThrow(ProtocolError)
    expect(() => new Reader(new Uint8Array([0x78, 0xff, 0xff, 0xff, 0xff])).arbitrary()).toThrow(ProtocolError)
    expect(() => new Reader(new Uint8Array([0x6d, 200])).map()).toThrow(ProtocolError)
  })

  it('cuts frames out of pieces of any size', () => {
    const seen: number[] = []
    const packets: number[] = []
    const frames = new Frames({ packet: b => packets.push(b.length), samples: (_c, _s, _o, b) => seen.push(...b) })
    const all = new Uint8Array([...frame(NONE, new Uint8Array([1, 2, 3])), ...frame(0, new Uint8Array([4, 5, 6, 7]))])
    for (const byte of all) frames.push(new Uint8Array([byte]))
    expect(packets).toEqual([3])
    expect(seen).toEqual([4, 5, 6, 7])
  })

  it('ends on a frame longer than it takes, or one in shared memory', () => {
    const sink = { packet: () => {}, samples: () => {} }
    const huge = new Uint8Array(20)
    new DataView(huge.buffer).setUint32(0, 1 << 30)
    expect(() => new Frames(sink).push(huge)).toThrow(ProtocolError)
    const shm = frame(0, new Uint8Array(4))
    shm[16] = 0x80
    expect(() => new Frames(sink).push(shm)).toThrow(ProtocolError)
  })
})

describe('samples', () => {
  it('keeps a value through every format', () => {
    const value = new Float32Array([0.5, -0.25])
    for (let format = 0; format < WIDTH.length; format++) {
      const spec = { format, channels: 2, rate: 8000 }
      const bytes = encode(value, spec, [1, 2])
      expect(bytes.length).toBe(2 * WIDTH[format]!)
      const back = new Float32Array(2)
      decode(bytes, spec, [1, 2], back, 0, 0)
      expect(back[0]).toBeCloseTo(0.5, 1)
      expect(back[1]).toBeCloseTo(-0.25, 1)
    }
  })

  it('brings more than two channels down to two without clipping', () => {
    const { left, right } = matrix([1, 2, 3, 7, 5, 6])
    expect(left.reduce((a, b) => a + b)).toBeLessThanOrEqual(1.0001)
    expect(right.reduce((a, b) => a + b)).toBeLessThanOrEqual(1.0001)
    expect(left[1]).toBe(0)
  })

  it('weighs more than two channels as a daemon does', () => {
    // Measured from PulseAudio 16.1, channel by channel: 5.1 (FL FR RL RR FC LFE), 7.1, two rears alone, a centre pair.
    const near = (map: number[], left: number[]) => matrix(map).left.forEach((w, i) => expect(w).toBeCloseTo(left[i]!, 2))
    near([1, 2, 5, 6, 3, 7], [0.621, 0, 0.069, 0, 0.310, 0])
    near([1, 2, 5, 6, 3, 7, 10, 11], [0.621, 0, 0.035, 0, 0.310, 0, 0.035, 0])
    near([10, 11, 3], [0.667, 0, 0.333])
    near([5, 6], [1, 0])
    near([3, 7, 4], [0.25, 0, 0.25])
  })

  it('is resampled by the mixer at the ratio of the rates, and says when it runs dry', () => {
    const ring = createRing(512, 1, 24000)
    for (let i = 0; i < 100; i++) ring.data[i] = i / 100
    Atomics.store(ring.head, H.write, 100)
    Atomics.store(ring.head, H.flags, FLAG.playing)
    const left = new Float32Array(128), right = new Float32Array(128)
    const voice = { ring, frac: 0 }
    mixVoice(voice, left, right, 48000)
    expect(queued(ring)).toBe(36)
    expect(left[21]).toBeCloseTo(0.105, 3)
    expect(right[21]).toBeCloseTo(0.105, 3)
    expect(mixVoice(voice, left, right, 48000)).toBe(true)
    expect(queued(ring)).toBe(0)
    expect(Atomics.load(ring.head, H.dry)).toBe(1)
    expect(mixVoice(voice, left, right, 48000)).toBe(false)
  })
})

describe('a playback stream', () => {
  const asked = { maxlength: any, tlength: 19200, prebuf: any, minreq: any, adjustLatency: false, earlyRequests: false }
  const make = () => {
    const log: string[] = []
    const stream = new Playback(stereo, [1, 2], asked, false, [0x10000, 0x10000], false, 0.02, {
      request: n => log.push(`request ${n}`), started: () => log.push('started'), underflow: () => log.push('underflow'),
      overflow: () => log.push('overflow'), drained: () => log.push('drained'),
    })
    return { stream, log }
  }

  it('starts once it has enough, asks again as it is read, and runs dry', () => {
    const { stream, log } = make()
    expect(stream.firstRequest()).toBe(19200)
    stream.write(new Uint8Array(4000))
    stream.update(0)
    expect(stream.playing).toBe(false)
    stream.write(new Uint8Array(15200))
    stream.update(0)
    expect(log).toEqual(['started'])
    mixVoice({ ring: stream.ring, frac: 0 }, new Float32Array(2400), new Float32Array(2400), 48000)
    stream.update(0)
    expect(log).toEqual(['started', 'request 9600'])
    mixVoice({ ring: stream.ring, frac: 0 }, new Float32Array(4800), new Float32Array(4800), 48000)
    stream.update(0)
    expect(log.at(-2)).toBe('underflow')
    expect(log.at(-1)).toBe('request 14400')    // what was read, and 25 ms (4800 bytes) more after running dry
  })

  it('asks again for what a client wrote unasked, which is what brings the client to write', () => {
    const { stream, log } = make()
    stream.firstRequest()
    stream.write(new Uint8Array(19200))
    stream.write(new Uint8Array(9600))    // unasked: the client now owes itself 9600 bytes less than nothing
    mixVoice({ ring: stream.ring, frac: 0 }, new Float32Array(2400), new Float32Array(2400), 48000)
    stream.update(0)
    log.length = 0
    mixVoice({ ring: stream.ring, frac: 0 }, new Float32Array(4800), new Float32Array(4800), 48000)
    stream.update(0)
    // Its count is 9600 below zero: a request of that or less would call nobody.
    const asked = Number(log.find(l => l.startsWith('request'))?.split(' ')[1] ?? 0)
    expect(asked).toBeGreaterThan(9600)
  })

  it('takes a rewind no further back than what it still holds', () => {
    const { stream } = make()
    stream.write(new Uint8Array(400))
    stream.seek(0, -4000)
    expect(stream.queuedBytes).toBe(0)
    expect(stream.written).toBe(0)
    stream.seek(0, 800)
    expect(stream.queuedBytes).toBe(800)
  })

  it('bounds what a client asks for', () => {
    const a = fixAttr(stereo, { ...asked, tlength: 0xfffffff0, maxlength: 0xfffffff0, minreq: 0 }, 0.02)
    expect(a.tlength).toBeLessThanOrEqual(a.maxlength)
    expect(a.maxlength).toBeLessThanOrEqual(4 << 20)
    expect(a.minreq).toBeGreaterThan(0)
  })
})

describe('a bad client', () => {
  it('loses its own connection and nobody else\'s', async () => {
    const socket = join(tmpdir(), `sound-test-${process.pid}`)
    const s = await stand({ socket, blocked: true })
    const good = connect(socket)
    const bad = connect(socket)
    const closed = new Promise<void>(resolve => { bad.on('close', () => { resolve() }) })
    bad.on('data', () => {})
    bad.write(new Uint8Array(64).fill(0xee))
    await closed
    const auth = new Writer().u32(8).u32(0).u32(35).arbitrary(new Uint8Array(256)).done()
    const answer = new Promise<Uint8Array>(resolve => { good.once('data', resolve) })
    good.write(frame(NONE, auth))
    const reply = new Reader((await answer).subarray(20))
    expect([reply.u32(), reply.u32(), reply.u32()]).toEqual([2, 0, 35])
    expect(s.warnings.length).toBe(1)
    good.destroy()
    s.close()
  })
})

describe('a microphone that was refused', () => {
  it('is asked for again after a few seconds', async () => {
    vi.useFakeTimers({ toFake: ['performance'] })
    try {
      const server = new SoundServer({ page: () => {}, worklet: () => {}, warn: () => {} })
      server.microphone(false, 0)
      expect(server.micDenied).toBe(true)
      vi.advanceTimersByTime(6000)
      expect(server.micDenied).toBe(false)
      server.close()
    } finally { vi.useRealTimers() }
  })
})
