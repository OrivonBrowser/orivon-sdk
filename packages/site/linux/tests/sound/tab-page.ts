// The page of the tab test: the sound server as a site has it, its socket bridged to the test process, and a tap on what
// reaches the speaker.
import { startSound } from '../../src/sound/page.ts'
import { Writer } from '../../src/sound/server/tagstruct.ts'
import { frame } from '../../src/sound/server/framing.ts'
import { NONE } from '../../src/sound/server/protocol.ts'
import type { FromHost, ToHost } from '../../src/seams.ts'

declare global {
  interface Window {
    toNode (connection: number, data: string | null): void
    fromNode (connection: number, kind: 'open' | 'data' | 'close', data?: string): void
    start (): Promise<void>
    ready: Promise<void>
    own: MessagePort
    heard (): number[]
    contextState (): { state: string, time: number, rate: number }
  }
}

let recorded: number[] = []

function tap (): void {
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
    const to = args[0]
    if (this instanceof AudioWorkletNode && to instanceof AudioDestinationNode) {
      const meter = this.context.createScriptProcessor(1024, 2, 2)
      meter.onaudioprocess = event => {
        const samples = event.inputBuffer.getChannelData(0)
        if (recorded.length < 48000 * 20) for (const x of samples) recorded.push(x)
      }
      Reflect.apply(connect, this, [meter])
      Reflect.apply(connect, meter, [to])
    }
    return Reflect.apply(connect, this, args) as AudioNode
  } as typeof connect
}

window.start = async () => {
  tap()
  const sound = await startSound({ workletUrl: 'worklet.js', workerUrl: 'worker.js' })
  window.own = sound.connect()
  const port = sound.connect()
  port.onmessage = (event: MessageEvent<ToHost>) => {
    const m = event.data
    if (m.type === 'data') window.toNode(m.connection, btoa(Array.from(m.bytes, b => String.fromCharCode(b)).join('')))
    else if (m.type === 'close') window.toNode(m.connection, null)
  }
  window.fromNode = (connection, kind, data) => {
    const bytes = Uint8Array.from(atob(data ?? ''), c => c.charCodeAt(0))
    const message: FromHost = kind === 'open' ? { type: 'open', connection, pid: 1 } : kind === 'data'
      ? { type: 'data', connection, bytes, files: [] } : { type: 'close', connection }
    port.postMessage(message)
  }
  window.heard = () => recorded.splice(0)
  window.contextState = () => ({ state: sound.context.state, time: sound.context.currentTime, rate: sound.context.sampleRate })
}

// Started by the page itself: a call from the test would count as a press.
window.ready = window.start()

// Low enough a rate that the whole tone fits one ring.
const RATE = 24000
/** The page as its own client, for the hidden-tab run, where no driver may touch it: plays a 1 kHz tone. */
async function selfPlay (seconds: number): Promise<void> {
  await window.ready
  const port = window.own
  port.onmessage = () => {}
  port.postMessage({ type: 'open', connection: 0, pid: 1 } satisfies FromHost)
  const send = (bytes: Uint8Array, channel = NONE): void => {
    port.postMessage({ type: 'data', connection: 0, bytes: frame(channel, bytes), files: [] } satisfies FromHost)
  }
  send(new Writer().u32(8).u32(0).u32(35).arbitrary(new Uint8Array(256)).done())
  const bytes = seconds * RATE * 4
  const w = new Writer().u32(3).u32(1).spec({ format: 3, channels: 2, rate: RATE }).map([1, 2]).u32(NONE).string(null)
    .u32(NONE).bool(false).u32(bytes).u32(0).u32(NONE).u32(NONE).cvolume([0x10000, 0x10000])
  for (let i = 0; i < 7; i++) w.bool(false)
  w.bool(false).bool(false).proplist(new Map()).bool(true).bool(false).bool(false).bool(false).bool(false).bool(false).bool(false).u8(0)
  send(w.done())
  const pcm = new Int16Array(seconds * RATE * 2)
  for (let i = 0; i < pcm.length; i++) pcm[i] = Math.round(16000 * Math.sin(2 * Math.PI * 1000 * (i >> 1) / RATE))
  send(new Uint8Array(pcm.buffer), 0)
}
if (location.hash === '#self') void selfPlay(16)
