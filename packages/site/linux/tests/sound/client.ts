// A client in a test: packets handed to a connection of the server, and what it answered.
import { SoundServer } from '../../src/sound/server/server.ts'
import { Connection } from '../../src/sound/server/connection.ts'
import { frame } from '../../src/sound/server/framing.ts'
import { Reader, Writer, props } from '../../src/sound/server/tagstruct.ts'
import { CMD, NONE } from '../../src/sound/server/protocol.ts'
import type { ToWorklet } from '../../src/sound/messages.ts'

export interface Answer { ok: boolean, command: number, tag: number, body: Reader }

export function client () {
  const heard: Answer[] = []
  const worklet: ToWorklet[] = []
  const warnings: string[] = []
  const server = new SoundServer({ page: () => {}, worklet: m => { worklet.push(m) }, warn: t => { warnings.push(t) } })
  server.context(48000, 0.02, 'running')
  const connection = new Connection(server, 0, bytes => {
    if (new DataView(bytes.buffer, bytes.byteOffset).getUint32(4) !== NONE) return
    const body = new Reader(bytes.slice(20))
    const command = body.u32(), tag = body.u32()
    heard.push({ ok: command === CMD.reply, command, tag, body })
  }, () => {})
  server.connections.set('0:0', connection)
  let tag = 0
  /** Sends a command and gives back its answer: `ok` false is an error, whose code the body holds. */
  const ask = (command: number, write: (w: Writer) => Writer = w => w): Answer => {
    const mine = ++tag
    connection.receive(frame(NONE, write(new Writer().u32(command).u32(mine)).done()))
    const answer = heard.find(a => a.tag === mine)
    if (answer === undefined) throw new Error(`no answer to ${command}`)
    return answer
  }
  ask(CMD.auth, w => w.u32(35).arbitrary(new Uint8Array(256)))
  ask(CMD.setClientName, w => w.proplist(props({ 'application.name': 'test' })))
  /** A playback stream of 16-bit stereo, not corked unless asked. */
  const stream = (options: { corked?: boolean, map?: number[], channels?: number, format?: number, rate?: number } = {}) => {
    const channels = options.channels ?? 2
    const a = ask(CMD.createPlayback, w => {
      w.spec({ format: options.format ?? 3, channels, rate: options.rate ?? 48000 }).map(options.map ?? (channels === 1 ? [0] : [1, 2]))
        .u32(NONE).string(null).u32(NONE).bool(options.corked === true).u32(NONE).u32(NONE).u32(NONE).u32(0).cvolume(Array<number>(channels).fill(0x10000))
      for (let i = 0; i < 9; i++) w.bool(false)
      w.proplist(props({ 'media.name': 'first' })).bool(true).bool(false).bool(false).bool(false).bool(false).bool(false).bool(false).u8(0)
      return w
    })
    return { channel: a.body.u32(), index: a.body.u32() }
  }
  return { server, connection, ask, stream, heard, worklet, warnings }
}
