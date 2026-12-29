// Making, ending and steering streams.
import { CMD, ERR, EVENT, LIMIT, NONE, ProtocolError, Refused } from './protocol.ts'
import { Playback, type Asked } from './playback.ts'
import { Recording } from './record.ts'
import { validSpec, NAMES } from './formats.ts'
import { text, merged, type Reader, type SampleSpec, type Proplist } from './tagstruct.ts'
import { SINK, SOURCE } from './info.ts'
import type { Connection, Handler } from './connection.ts'
import type { PlaybackState } from './server.ts'

const INVALID = NONE

interface Format { encoding: number, props: Proplist }

/** What a client that names formats and no spec asks for: the first PCM one. */
function specOf (given: SampleSpec, map: number[], formats: Format[]): { spec: SampleSpec, map: number[] } {
  if (validSpec(given) && map.length === given.channels) return { spec: given, map }
  const pcm = formats.find(f => f.encoding === 1)
  if (pcm === undefined) throw new Refused(ERR.notSupported)
  const value = (name: string): string => (text(pcm.props.get(name)) ?? '').replace(/[[\]" ]/g, '').split(',')[0] ?? ''
  const spec = {
    format: NAMES.indexOf(value('format.sample_format') || 's16le'),
    channels: Number(value('format.channels') || 2),
    rate: Number(value('format.rate') || 44100),
  }
  if (!validSpec(spec)) throw new Refused(ERR.invalid)
  return { spec, map: spec.channels === 1 ? [0] : Array.from({ length: spec.channels }, (_, i) => i + 1) }
}

function formats (args: Reader): Format[] {
  return Array.from({ length: args.u8() }, () => args.format())
}

/** Refuses a stream past what one connection, one program or all of them may have; `rings` are the bytes it would add. */
function room (connection: Connection, rings = 0): void {
  const { server, program } = connection
  const all = [...server.connections.values()]
  const mine = all.filter(c => c.program === program)
  const streams = (list: readonly Connection[]): number => list.reduce((n, c) => n + c.playbacks.size + c.records.size, 0)
  const held = (list: readonly Connection[]): number => list.reduce((n, c) => n + [...c.playbacks.values()].reduce((m, p) => m + p.stream.ring.buffer.byteLength, 0), 0)
  if (connection.playbacks.size + connection.records.size >= LIMIT.streams ||
      streams(mine) >= LIMIT.programStreams || streams(all) >= LIMIT.serverStreams ||
      held(mine) + rings > LIMIT.programRings || held(all) + rings > LIMIT.serverRings) {
    server.warn('Sound: a program asked for more streams or larger buffers than one program may have; the stream is refused')
    throw new Refused(ERR.tooLarge)
  }
}

function device (index: number, name: string | null, mine: string): void {
  if (index !== INVALID && index !== 0) throw new Refused(ERR.noEntity)
  if (name !== null && name !== mine && name !== '@DEFAULT_SINK@' && name !== '@DEFAULT_SOURCE@') throw new Refused(ERR.noEntity)
}

const createPlayback: Handler = (connection, args, reply) => {
  const given = args.spec(), givenMap = args.map()
  const sinkIndex = args.u32(), sinkName = args.string()
  const maxlength = args.u32(), corked = args.bool(), tlength = args.u32(), prebuf = args.u32(), minreq = args.u32()
  args.u32()                                             // sync id
  const volume = args.cvolume()
  for (let i = 0; i < 7; i++) args.bool()                // no remap, no remix, fix format, rate, channels, no move, variable rate
  const muted = args.bool(), adjustLatency = args.bool()
  const props = args.proplist()
  let volumeSet = true, earlyRequests = false, mutedSet = false
  if (connection.version >= 14) { volumeSet = args.bool(); earlyRequests = args.bool() }
  if (connection.version >= 15) { mutedSet = args.bool(); args.bool(); args.bool() }
  if (connection.version >= 17) args.bool()              // relative volume
  if (connection.version >= 18 && args.bool()) throw new Refused(ERR.notSupported)   // passthrough
  const asked = connection.version >= 21 ? formats(args) : []
  const { spec, map } = specOf(given, givenMap, asked)
  if (!args.done) throw new ProtocolError('more than a playback stream takes')
  device(sinkIndex, sinkName, SINK)
  room(connection)

  const { server } = connection
  const channel = connection.channel('playback')
  const volumes = volumeSet && volume.length === spec.channels ? volume : Array.from({ length: spec.channels }, () => 0x10000)
  const ask: Asked = { maxlength, tlength, prebuf, minreq, adjustLatency, earlyRequests }
  const stream = new Playback(spec, map, ask, corked, volumes, (muted || mutedSet) && muted, server.latency, {
    request: bytes => { connection.packetOut(connection.notice(CMD.request).u32(channel).u32(bytes)) },
    started: () => { connection.packetOut(connection.notice(CMD.started).u32(channel)) },
    underflow: at => {
      const w = connection.notice(CMD.underflow).u32(channel)
      if (connection.version >= 23) w.s64(at)
      connection.packetOut(w)
    },
    overflow: () => { connection.packetOut(connection.notice(CMD.overflow).u32(channel)) },
    drained: tag => { if (connection.playbacks.has(channel)) connection.simple(tag) },
  })
  room(connection, stream.ring.buffer.byteLength)
  stream.setGains(server.sinkVolume, server.sinkMuted)
  const state: PlaybackState = {
    index: server.indices().playback(), channel, stream, props: merged(new Map(), props), client: connection.client,
    voice: server.indices().voice(), name: text(props.get('media.name')) ?? '',
  }
  connection.playbacks.set(channel, state)
  server.outside.worklet({ type: 'add', id: state.voice, buffer: stream.ring.buffer })
  server.subscribed(EVENT.sinkInput, EVENT.isNew, state.index)

  const a = stream.attr
  reply.u32(channel).u32(state.index).u32(stream.firstRequest())
    .u32(a.maxlength).u32(a.tlength).u32(a.prebuf).u32(a.minreq)
    .spec(spec).map(map).u32(0).string(SINK).bool(false)
  reply.usec(server.latency * 1e6)
  if (connection.version >= 21) reply.format(1, new Map())
}

const createRecord: Handler = (connection, args, reply) => {
  const given = args.spec(), givenMap = args.map()
  const sourceIndex = args.u32(), sourceName = args.string()
  const maxlength = args.u32(), corked = args.bool(), fragsize = args.u32()
  for (let i = 0; i < 7; i++) args.bool()
  args.bool(); args.bool()                               // peak detect, adjust latency
  const props = args.proplist()
  const direct = args.u32()
  if (connection.version >= 14) args.bool()
  if (connection.version >= 15) { args.bool(); args.bool() }
  let asked: Format[] = [], volume: number[] = [], muted = false, volumeSet = false
  if (connection.version >= 22) {
    asked = formats(args)
    volume = args.cvolume(); muted = args.bool(); volumeSet = args.bool()
    args.bool(); args.bool()                             // muted set, relative volume
    if (args.bool()) throw new Refused(ERR.notSupported)
  }
  const { spec, map } = specOf(given, givenMap, asked)
  if (!args.done) throw new ProtocolError('more than a record stream takes')
  if (direct !== INVALID) throw new Refused(ERR.notSupported)
  device(sourceIndex, sourceName, SOURCE)
  room(connection)
  const { server } = connection
  if (server.micDenied) throw new Refused(ERR.access)

  const channel = connection.channel('record')
  const volumes = volumeSet && volume.length === spec.channels ? volume : Array.from({ length: spec.channels }, () => 0x10000)
  const stream = new Recording(spec, map, maxlength, fragsize, corked, volumes, server.captureRing(), Math.round(server.micLatency * server.rate), bytes => { connection.samplesOut(channel, bytes) })
  stream.muted = muted
  const index = server.indices().record()
  connection.watch()
  connection.records.set(channel, { index, channel, stream, props: merged(new Map(), props), client: connection.client, name: text(props.get('media.name')) ?? '' })
  server.subscribed(EVENT.sourceOutput, EVENT.isNew, index)

  reply.u32(channel).u32(index).u32(stream.maxlength).u32(stream.fragsize)
    .spec(spec).map(map).u32(0).string(SOURCE).bool(false).usec(server.micLatency * 1e6)
  if (connection.version >= 22) reply.format(1, new Map())
}

const playbackSwitch: Handler = (connection, args, _reply, _tag, command) => {
  const { stream } = connection.playback(args.u32())
  if (command === CMD.corkPlayback) stream.corked = args.bool()
  else if (command === CMD.flushPlayback) stream.flush()
  else if (command === CMD.triggerPlayback) stream.trigger()
  else stream.prebuffer()
}

const drain: Handler = (connection, args, _reply, tag) => {
  if (!connection.playback(args.u32()).stream.drain(tag)) throw new Refused(ERR.tooLarge)
  return false
}

const latency: Handler = (connection, args, reply, _tag, command) => {
  const channel = args.u32()
  const sent = args.timeval()
  const now = Date.now()
  const { server } = connection
  if (command === CMD.playbackLatency) {
    const { stream } = connection.playback(channel)
    const sink = server.state === 'running' ? server.latency : 0
    stream.update(sink)
    const read = stream.readIndex
    reply.usec(sink * 1e6).usec(0).bool(stream.playing && stream.queuedBytes > 0)
      .timeval(sent.sec, sent.usec).timeval(Math.floor(now / 1000), (now % 1000) * 1000)
      .s64(stream.written).s64(read)
    if (connection.version >= 13) reply.u64(stream.underrunFor).u64(stream.playingFor)
    server.outside.page({ type: 'latency' })
    return
  }
  const { stream } = connection.record(channel)
  reply.usec(0).usec(server.micLatency * 1e6).bool(!stream.corked)
    .timeval(sent.sec, sent.usec).timeval(Math.floor(now / 1000), (now % 1000) * 1000)
    .s64(stream.produced).s64(stream.produced)
}

const remove: Handler = (connection, args, _reply, _tag, command) => {
  const channel = args.u32()
  if (command === CMD.deletePlayback) { connection.playback(channel); connection.removePlayback(channel) }
  else { connection.record(channel); connection.removeRecord(channel) }
}

const recordSwitch: Handler = (connection, args, _reply, _tag, command) => {
  const channel = args.u32()
  const { stream } = connection.record(channel)
  if (command === CMD.corkRecord) stream.corked = args.bool()
  else connection.unkeep(channel)
  const ring = connection.server.capture
  if (ring !== undefined) stream.flush(ring)
}

export const STREAMS: Record<number, Handler> = {
  [CMD.createPlayback]: createPlayback,
  [CMD.createRecord]: createRecord,
  [CMD.deletePlayback]: remove,
  [CMD.deleteRecord]: remove,
  [CMD.corkPlayback]: playbackSwitch,
  [CMD.flushPlayback]: playbackSwitch,
  [CMD.triggerPlayback]: playbackSwitch,
  [CMD.prebufPlayback]: playbackSwitch,
  [CMD.drain]: drain,
  [CMD.playbackLatency]: latency,
  [CMD.recordLatency]: latency,
  [CMD.corkRecord]: recordSwitch,
  [CMD.flushRecord]: recordSwitch,
}
