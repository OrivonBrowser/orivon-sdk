// Volumes, mutes, names, properties and buffer sizes.
import { CMD, ERR, EVENT, NONE, Refused } from './protocol.ts'
import { validSpec } from './formats.ts'
import { merged, text, type Proplist } from './tagstruct.ts'
import type { Connection, Handler } from './connection.ts'
import type { PlaybackState, RecordState } from './server.ts'

/** A sink or source named as `pactl` names it: by index or by name. */
function device (args: Parameters<Handler>[1], name: string): void {
  const index = args.u32(), given = args.string()
  if (!(index === 0 || (index === NONE && (given === null || given === name || given.startsWith('@DEFAULT_'))))) throw new Refused(ERR.noEntity)
}

function input (connection: Connection, index: number): PlaybackState {
  const s = connection.server.playbacks.find(p => p.index === index)
  if (s === undefined) throw new Refused(ERR.noEntity)
  return s
}
function output (connection: Connection, index: number): RecordState {
  const s = connection.server.records.find(p => p.index === index)
  if (s === undefined) throw new Refused(ERR.noEntity)
  return s
}

/** A volume for each channel; one given for all is spread. */
function fit (values: number[], channels: number): number[] {
  if (values.length !== channels && values.length !== 1) throw new Refused(ERR.invalid)
  return Array.from({ length: channels }, (_, i) => values[i] ?? values[0]!)
}

const sinkVolume: Handler = (connection, args, _reply, _tag, command) => {
  const { server } = connection
  const sink = command === CMD.sinkVolume || command === CMD.sinkMute
  device(args, sink ? 'orivon_output' : 'orivon_microphone')
  if (command === CMD.sinkVolume) server.sinkVolume = fit(args.cvolume(), 2)
  else if (command === CMD.sourceVolume) server.sourceVolume = fit(args.cvolume(), 2)
  else if (command === CMD.sinkMute) server.sinkMuted = args.bool()
  else server.sourceMuted = args.bool()
  server.gains()
  server.subscribed(sink ? EVENT.sink : EVENT.source, EVENT.change, 0)
}

const inputVolume: Handler = (connection, args, _reply, _tag, command) => {
  const s = input(connection, args.u32())
  if (command === CMD.sinkInputVolume) s.stream.volumes = fit(args.cvolume(), s.stream.spec.channels)
  else s.stream.muted = args.bool()
  connection.server.gains()
  connection.server.subscribed(EVENT.sinkInput, EVENT.change, s.index)
}

const outputVolume: Handler = (connection, args, _reply, _tag, command) => {
  const s = output(connection, args.u32())
  if (command === CMD.sourceOutputVolume) s.stream.volumes = fit(args.cvolume(), s.stream.spec.channels)
  else s.stream.muted = args.bool()
  connection.server.subscribed(EVENT.sourceOutput, EVENT.change, s.index)
}

/** The new name is the stream's `media.name` too, as a daemon keeps them. */
const name: Handler = (connection, args, _reply, _tag, command) => {
  const channel = args.u32()
  const value = args.string() ?? ''
  const playback = command === CMD.playbackName
  const s = playback ? connection.playback(channel) : connection.record(channel)
  s.name = value
  changed(connection, playback, s.index)
}

const changed = (connection: Connection, playback: boolean, index: number): void => {
  connection.server.subscribed(playback ? EVENT.sinkInput : EVENT.sourceOutput, EVENT.change, index)
}

// pa_update_mode_t: 0 puts the new list in place of the old, 1 adds only what is missing, 2 adds and replaces.
function updated (old: Proplist, mode: number, next: Proplist): Proplist {
  if (mode === 0) return merged(new Map(), next)
  if (mode === 1) return merged(new Map(), merged(next, old))
  return merged(old, next)
}

const proplist: Handler = (connection, args, _reply, _tag, command) => {
  if (command === CMD.updateClientProplist) {
    const mode = args.u32()
    connection.client.props = updated(connection.client.props, mode, args.proplist())
    connection.server.subscribed(EVENT.client, EVENT.change, connection.client.index)
    return
  }
  const channel = args.u32()
  const playback = command === CMD.updatePlaybackProplist
  const s = playback ? connection.playback(channel) : connection.record(channel)
  const mode = args.u32()
  const given = args.proplist()
  s.props = updated(s.props, mode, given)
  const media = given.get('media.name')
  if (media !== undefined) s.name = text(media) ?? s.name
  changed(connection, playback, s.index)
}

const removeProplist: Handler = (connection, args, _reply, _tag, command) => {
  const playback = command === CMD.removePlaybackProplist
  const s = command === CMD.removeClientProplist ? undefined : playback ? connection.playback(args.u32()) : connection.record(args.u32())
  const props = new Map(s === undefined ? connection.client.props : s.props)
  for (let key = args.string(); key !== null; key = args.string()) props.delete(key)
  if (s === undefined) {
    connection.client.props = props
    connection.server.subscribed(EVENT.client, EVENT.change, connection.client.index)
  } else {
    s.props = props
    changed(connection, playback, s.index)
  }
}

/** A program may move its stream to the one sink or source there is. */
const move: Handler = (connection, args, _reply, _tag, command) => {
  const playback = command === CMD.moveSinkInput
  const s = playback ? input(connection, args.u32()) : output(connection, args.u32())
  device(args, playback ? 'orivon_output' : 'orivon_microphone')
  changed(connection, playback, s.index)
}

/** The default is what there is: naming anything else is an error. */
const setDefault: Handler = (_connection, args, _reply, _tag, command) => {
  const given = args.string()
  if (given === null || (given !== (command === CMD.setDefaultSink ? 'orivon_output' : 'orivon_microphone') && !given.startsWith('@DEFAULT_'))) throw new Refused(ERR.noEntity)
}

/** A sink or source with no ports, as the null sink of a daemon has none. */
const port: Handler = (_connection, args, _reply, _tag, command) => {
  device(args, command === CMD.sinkPort ? 'orivon_output' : 'orivon_microphone')
  throw new Refused(ERR.notImplemented)
}

/** Cards, modules, samples and port offsets: there are none to name. */
const absent: Handler = () => { throw new Refused(ERR.noEntity) }

const ignored: Handler = () => {}

const playbackAttr: Handler = (connection, args, reply) => {
  const s = connection.playback(args.u32())
  const maxlength = args.u32(), tlength = args.u32(), prebuf = args.u32(), minreq = args.u32()
  const adjustLatency = args.bool()
  const earlyRequests = connection.version >= 14 ? args.bool() : false
  s.stream.setAttr({ maxlength, tlength, prebuf, minreq, adjustLatency, earlyRequests }, connection.server.latency)
  const a = s.stream.attr
  reply.u32(a.maxlength).u32(a.tlength).u32(a.prebuf).u32(a.minreq).usec(connection.server.latency * 1e6)
}

const recordAttr: Handler = (connection, args, reply) => {
  const s = connection.record(args.u32())
  args.u32(); args.u32()                            // the fragment keeps its size
  reply.u32(s.stream.maxlength).u32(s.stream.fragsize).usec(connection.server.micLatency * 1e6)
}

const rate: Handler = (connection, args, _reply, _tag, command) => {
  const channel = args.u32(), value = args.u32()
  if (command !== CMD.playbackRate) throw new Refused(ERR.notSupported)
  const { stream } = connection.playback(channel)
  if (!validSpec({ ...stream.spec, rate: value })) throw new Refused(ERR.invalid)
  stream.setRate(value)
}

const unsupported = (what: string): Handler => connection => {
  connection.server.warn(`Sound: ${what} is not supported`)
  throw new Refused(ERR.notSupported)
}

export const CONTROLS: Record<number, Handler> = {
  [CMD.sinkVolume]: sinkVolume, [CMD.sourceVolume]: sinkVolume, [CMD.sinkMute]: sinkVolume, [CMD.sourceMute]: sinkVolume,
  [CMD.sinkInputVolume]: inputVolume, [CMD.sinkInputMute]: inputVolume,
  [CMD.sourceOutputVolume]: outputVolume, [CMD.sourceOutputMute]: outputVolume,
  [CMD.playbackName]: name, [CMD.recordName]: name,
  [CMD.updateClientProplist]: proplist, [CMD.updatePlaybackProplist]: proplist, [CMD.updateRecordProplist]: proplist,
  [CMD.removeClientProplist]: removeProplist, [CMD.removePlaybackProplist]: removeProplist, [CMD.removeRecordProplist]: removeProplist,
  [CMD.moveSinkInput]: move, [CMD.moveSourceOutput]: move,
  [CMD.setDefaultSink]: setDefault, [CMD.setDefaultSource]: setDefault,
  [CMD.sinkPort]: port, [CMD.sourcePort]: port, [CMD.cardProfile]: absent, [CMD.portLatencyOffset]: absent,
  [CMD.unloadModule]: absent, [CMD.removeSample]: absent, [CMD.objectMessage]: absent, [CMD.suspendSink]: ignored, [CMD.suspendSource]: ignored,
  [CMD.playbackAttr]: playbackAttr, [CMD.recordAttr]: recordAttr,
  [CMD.playbackRate]: rate, [CMD.recordRate]: rate,
  [CMD.extension]: () => { throw new Refused(ERR.noExtension) },
  [CMD.playSample]: unsupported('the sample cache (pa_context_play_sample)'),
  [CMD.createUpload]: unsupported('the sample cache (pa_stream_connect_upload)'),
  [CMD.loadModule]: unsupported('loading a PulseAudio module'),
  [CMD.killClient]: unsupported('ending another client'),
  [CMD.killSinkInput]: unsupported('ending another stream'),
  [CMD.killSourceOutput]: unsupported('ending another stream'),
}
