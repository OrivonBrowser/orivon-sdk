// Names, properties, moves and defaults, answered as a daemon with one sink and one source answers them.
import { describe, expect, it } from 'vitest'
import { client } from './client.ts'
import { CMD, ERR, EVENT, NONE } from '../../src/sound/server/protocol.ts'
import { props } from '../../src/sound/server/tagstruct.ts'
import { decode } from '../../src/sound/server/formats.ts'
import { fixAttr } from '../../src/sound/server/playback.ts'

const any = 0xffffffff

const events = (c: ReturnType<typeof client>): [number, number][] => c.heard.filter(a => a.command === CMD.subscribeEvent).map(a => [a.body.u32(), a.body.u32()])
const nameOf = (c: ReturnType<typeof client>, index: number): { name: string | null, keys: string[] } => {
  const a = c.ask(CMD.sinkInputInfo, w => w.u32(index))
  a.body.u32()
  return { name: a.body.string(), keys: [...(c.server.playbacks.find(p => p.index === index)?.props.keys() ?? [])] }
}

describe('what a daemon answers', () => {
  it('takes a new media.name as the stream\'s name, and tells who listens', () => {
    const c = client()
    const { channel, index } = c.stream()
    c.ask(CMD.subscribe, w => w.u32(0x2ff))
    c.ask(CMD.updatePlaybackProplist, w => w.u32(channel).u32(2).proplist(props({ 'media.name': 'second', extra: 'x' })))
    expect(nameOf(c, index).name).toBe('second')
    expect(events(c)).toContainEqual([EVENT.sinkInput | EVENT.change, index])
    c.ask(CMD.removePlaybackProplist, w => w.u32(channel).string('extra').string(null))
    expect(nameOf(c, index).keys).not.toContain('extra')
  })

  it('merges, replaces and sets a client\'s properties as each mode says', () => {
    const c = client()
    const value = (): string | undefined => { const v = c.connection.client.props.get('k'); return v && new TextDecoder().decode(v.slice(0, -1)) }
    const update = (mode: number, list: Record<string, string>) => c.ask(CMD.updateClientProplist, w => w.u32(mode).proplist(props(list)))
    update(2, { k: 'one' })
    update(1, { k: 'two' })
    expect(value()).toBe('one')
    update(2, { k: 'two' })
    expect(value()).toBe('two')
    update(0, { other: 'x' })
    expect(value()).toBeUndefined()
    update(2, { k: 'one' })
    c.ask(CMD.removeClientProplist, w => w.string('k').string(null))
    expect(value()).toBeUndefined()
  })

  it('moves a stream to the one sink, and to no other', () => {
    const c = client()
    const { index } = c.stream()
    expect(c.ask(CMD.moveSinkInput, w => w.u32(index).u32(0).string(null)).ok).toBe(true)
    expect(c.ask(CMD.moveSinkInput, w => w.u32(index).u32(NONE).string('orivon_output')).ok).toBe(true)
    const no = c.ask(CMD.moveSinkInput, w => w.u32(index).u32(NONE).string('nothing'))
    expect([no.ok, no.body.u32()]).toEqual([false, ERR.noEntity])
  })

  it('refuses a subscription mask with a bit a daemon does not name', () => {
    const c = client()
    for (const mask of [0x100, 0x3ff, 0x400]) {
      const a = c.ask(CMD.subscribe, w => w.u32(mask))
      expect([a.ok, a.body.u32()]).toEqual([false, ERR.invalid])
    }
    expect(c.ask(CMD.subscribe, w => w.u32(0x2ff)).ok).toBe(true)
  })

  it('refuses a default that is not there, and names what has no ports or cards', () => {
    const c = client()
    expect(c.ask(CMD.setDefaultSink, w => w.string('orivon_output')).ok).toBe(true)
    expect(c.ask(CMD.setDefaultSink, w => w.string('nothing')).ok).toBe(false)
    expect(c.ask(CMD.setDefaultSource, w => w.string('@DEFAULT_SOURCE@')).ok).toBe(true)
    const port = c.ask(CMD.sinkPort, w => w.u32(0).string(null).string('nothing'))
    expect([port.ok, port.body.u32()]).toEqual([false, ERR.notImplemented])
    for (const command of [CMD.cardProfile, CMD.unloadModule, CMD.removeSample]) {
      const a = c.ask(command, w => w.u32(9).string(null).string('x'))
      expect([a.ok, a.body.u32()]).toEqual([false, ERR.noEntity])
    }
    expect(c.warnings).toEqual([])
  })
})

describe('a channel map', () => {
  const heard = (map: number[]): number[] => {
    const out = new Float32Array(2)
    const bytes = new Uint8Array(new Int16Array([16384, -8192]).buffer)
    decode(bytes, { format: 3, channels: 2, rate: 48000 }, map, out, 0, 0)
    return [...out]
  }
  it('puts each of two channels on the side it names', () => {
    expect(heard([1, 2])).toEqual([0.5, -0.25])
    expect(heard([2, 1])).toEqual([-0.25, 0.5])
    expect(heard([5, 6])).toEqual([0.5, -0.25])
  })
})

describe('a stream that asks for a total latency', () => {
  const asked = { maxlength: any, tlength: 48000 * 4 / 5, prebuf: any, minreq: any, adjustLatency: true, earlyRequests: false }
  const spec = { format: 3, channels: 2, rate: 48000 }
  it('counts the device\'s latency in it where the device is quick', () => {
    expect(fixAttr(spec, asked, 0.02).tlength).toBe(34560)
  })
  it('keeps a buffer the device can be fed from where the device is slow', () => {
    expect(fixAttr(spec, asked, 0.3).tlength).toBe(38400)
    expect(fixAttr(spec, asked, 0.1).tlength).toBe(26880)
  })
})

describe('what is refused', () => {
  it('names a command a developer asked for, not its number', () => {
    const c = client()
    expect(c.ask(CMD.exit, w => w).ok).toBe(false)
    expect(c.warnings).toEqual(['Sound: the PulseAudio command exit is not supported'])
  })
})
