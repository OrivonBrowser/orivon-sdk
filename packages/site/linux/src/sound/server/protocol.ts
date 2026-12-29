// The numbers of PulseAudio's native protocol, version 35.

export const VERSION = 35
export const NONE = 0xffffffff

export const CMD = {
  error: 0, reply: 2, createPlayback: 3, deletePlayback: 4, createRecord: 5, deleteRecord: 6, exit: 7, auth: 8, setClientName: 9,
  lookupSink: 10, lookupSource: 11, drain: 12, stat: 13, playbackLatency: 14, createUpload: 15, deleteUpload: 16, finishUpload: 17,
  playSample: 18, removeSample: 19, serverInfo: 20, sinkInfo: 21, sinkInfoList: 22, sourceInfo: 23, sourceInfoList: 24,
  moduleInfo: 25, moduleInfoList: 26, clientInfo: 27, clientInfoList: 28, sinkInputInfo: 29, sinkInputInfoList: 30,
  sourceOutputInfo: 31, sourceOutputInfoList: 32, sampleInfo: 33, sampleInfoList: 34, subscribe: 35, sinkVolume: 36,
  sinkInputVolume: 37, sourceVolume: 38, sinkMute: 39, sourceMute: 40, corkPlayback: 41, flushPlayback: 42, triggerPlayback: 43,
  setDefaultSink: 44, setDefaultSource: 45, playbackName: 46, recordName: 47, killClient: 48, killSinkInput: 49,
  killSourceOutput: 50, loadModule: 51, unloadModule: 52, recordLatency: 57, corkRecord: 58, flushRecord: 59, prebufPlayback: 60,
  request: 61, overflow: 62, underflow: 63, playbackKilled: 64, recordKilled: 65, subscribeEvent: 66, moveSinkInput: 67,
  moveSourceOutput: 68, sinkInputMute: 69, suspendSink: 70, suspendSource: 71, playbackAttr: 72, recordAttr: 73,
  playbackRate: 74, recordRate: 75, updateRecordProplist: 80, updatePlaybackProplist: 81, updateClientProplist: 82,
  removeRecordProplist: 83, removePlaybackProplist: 84, removeClientProplist: 85, started: 86, extension: 87, cardInfo: 88,
  cardInfoList: 89, cardProfile: 90, sinkPort: 96, sourcePort: 97, sourceOutputVolume: 98, sourceOutputMute: 99, portLatencyOffset: 100,
  objectMessage: 104,
} as const

export const ERR = {
  access: 1, command: 2, invalid: 3, noEntity: 5, protocol: 7, internal: 10, badState: 15, version: 17, tooLarge: 18,
  notSupported: 19, noExtension: 21, notImplemented: 23,
} as const

export const EVENT = { sink: 0, source: 1, sinkInput: 2, sourceOutput: 3, client: 5, isNew: 0, change: 0x10, remove: 0x20 } as const

export const VOLUME_NORM = 0x10000

/** What a client may ask for. A message past one of these ends its connection. */
export const LIMIT = {
  packet: 1 << 20, memblock: 4 << 20, streams: 32, clients: 128, proplist: 128, value: 1 << 17, channels: 32,
  rate: 768000, buffered: 4 << 20,
  // One program's share, and all programs' together, so that one cannot take what the next needs.
  programClients: 32, programStreams: 64, serverStreams: 256, programRings: 64 << 20, serverRings: 256 << 20,
  props: 64 << 10, drains: 8, held: 4 << 20, window: 64 << 10, gain: 8,
} as const

export class ProtocolError extends Error {}
/** The command is refused with this PulseAudio error; the connection goes on. */
export class Refused extends Error {
  readonly code: number
  constructor (code: number) { super(`refused ${code}`); this.code = code }
}
