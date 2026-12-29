// What `pactl` and a client's introspection see: one sink, one source, the clients and their streams.
import { Writer, props, type SampleSpec } from './tagstruct.ts'
import { NONE, VOLUME_NORM } from './protocol.ts'
import type { SoundServer, ClientState, PlaybackState, RecordState } from './server.ts'

export const SINK = 'orivon_output'
export const SOURCE = 'orivon_microphone'
const STEREO = [1, 2]
const DRIVER = 'orivon'

export const serverSpec = (rate: number): SampleSpec => ({ format: 3, channels: 2, rate })

export function writeServerInfo (w: Writer, server: SoundServer): void {
  w.string('pulseaudio').string('16.1').string('user').string('page').spec(serverSpec(server.rate))
    .string(SINK).string(SOURCE).u32(server.cookie).map(STEREO)
}

/** A sink or a source: the two differ in their names only. */
export function writeDevice (w: Writer, server: SoundServer, version: number, kind: 'sink' | 'source'): void {
  const sink = kind === 'sink'
  const volumes = sink ? server.sinkVolume : server.sourceVolume
  const latency = Math.round((sink ? server.latency : server.micLatency) * 1e6)
  const running = sink ? server.playing : server.recording
  w.u32(0).string(sink ? SINK : SOURCE).string(sink ? 'Page audio' : 'Microphone').spec(serverSpec(server.rate)).map(STEREO)
    .u32(NONE).cvolume(volumes).bool(sink ? server.sinkMuted : server.sourceMuted).u32(NONE).string(null).usec(latency)
    .string(DRIVER).u32(0x02 | 0x20)     // latency and decibel volume
  if (version >= 13) w.proplist(props({ 'device.description': sink ? 'Page audio' : 'Microphone', 'device.class': 'sound' })).usec(latency)
  if (version >= 15) w.volume(VOLUME_NORM).u32(running ? 0 : 1).u32(VOLUME_NORM + 1).u32(NONE)
  if (version >= 16) w.u32(0).string(null)
  if (version >= (sink ? 21 : 22)) w.u8(1).format(1, new Map())
}

export function writeClient (w: Writer, client: ClientState, version: number): void {
  const name = client.props.get('application.name')
  w.u32(client.index).string(name === undefined ? '' : new TextDecoder().decode(name.subarray(0, -1))).u32(NONE).string(DRIVER)
  if (version >= 13) w.proplist(client.props)
}

export function writeSinkInput (w: Writer, server: SoundServer, s: PlaybackState, version: number): void {
  const p = s.stream
  w.u32(s.index).string(s.name).u32(NONE).u32(s.client.index).u32(0).spec(p.spec).map(p.map).cvolume(p.volumes)
    .usec(Math.round(p.queuedBytes / (p.size * p.spec.rate) * 1e6)).usec(Math.round(server.latency * 1e6)).string('cubic').string(DRIVER)
  if (version >= 11) w.bool(p.muted)
  if (version >= 13) w.proplist(s.props)
  if (version >= 19) w.bool(p.corked)
  if (version >= 20) w.bool(true).bool(true)
  if (version >= 21) w.format(1, new Map())
}

export function writeSourceOutput (w: Writer, server: SoundServer, s: RecordState, version: number): void {
  const r = s.stream
  w.u32(s.index).string(s.name).u32(NONE).u32(s.client.index).u32(0).spec(r.spec).map(r.map)
    .usec(0).usec(Math.round(server.micLatency * 1e6)).string('linear').string(DRIVER)
  if (version >= 13) w.proplist(s.props)
  if (version >= 19) w.bool(r.corked)
  if (version >= 22) w.cvolume(r.volumes).bool(r.muted).bool(true).bool(true).format(1, new Map())
}
