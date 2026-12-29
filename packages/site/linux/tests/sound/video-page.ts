// A player as a video player is one, in the page: it sends more when the server asks (no timer of its own feeds it) and
// asks where the sound is, which is the clock a video keeps its pictures to. sync.ts hides the tab and reads it.
import { startSound } from '../../src/sound/page.ts'
import { Writer } from '../../src/sound/server/tagstruct.ts'
import { Frames, frame } from '../../src/sound/server/framing.ts'
import { CMD, NONE } from '../../src/sound/server/protocol.ts'
import type { FromHost, ToHost } from '../../src/seams.ts'

declare global {
  interface Window { player: { at: number[], wall: number[], hidden: boolean[], underflows: number, state: () => string } }
}

const RATE = 48000, BYTES = 4, LATENCY = 0.2

async function play (): Promise<void> {
  const sound = await startSound({ workletUrl: 'worklet.js', workerUrl: 'worker.js' })
  const port = sound.connect()
  const heard = { at: [] as number[], wall: [] as number[], hidden: [] as boolean[], underflows: 0, state: () => sound.context.state }
  window.player = heard
  const send = (bytes: Uint8Array, channel = NONE): void => {
    port.postMessage({ type: 'data', connection: 0, bytes: frame(channel, bytes), files: [] } satisfies FromHost)
  }
  let frames = 0
  const tone = (bytes: number): void => {
    const pcm = new Int16Array(bytes / 2)
    for (let i = 0; i < pcm.length; i += 2, frames++) pcm[i] = pcm[i + 1] = Math.round(3000 * Math.sin(2 * Math.PI * 440 * frames / RATE))
    send(new Uint8Array(pcm.buffer), 0)
  }
  let started = 0
  const answers = new Frames({
    samples: () => {},
    packet: bytes => {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      const command = view.getUint32(1), tag = view.getUint32(6)
      if (command === CMD.request) tone(view.getUint32(16))
      else if (command === CMD.underflow) heard.underflows++
      else if (command === CMD.started) started ||= performance.now()
      else if (command === CMD.reply && tag === 1) tone(view.getUint32(21))
      else if (command === CMD.reply && tag >= 100 && started > 0) {
        // read index (s64 at 57) less the sink's latency (usec at 11) is what reaches the ear.
        const seconds = Number(view.getBigInt64(57)) / (RATE * BYTES) - Number(view.getBigInt64(11)) / 1e6
        heard.at.push(seconds)
        heard.wall.push((performance.now() - started) / 1000)
        heard.hidden.push(document.hidden)
      }
    },
  })
  port.onmessage = (event: MessageEvent<ToHost>) => { if (event.data.type === 'data') answers.push(event.data.bytes) }
  port.postMessage({ type: 'open', connection: 0, pid: 1 } satisfies FromHost)
  send(new Writer().u32(CMD.auth).u32(0).u32(35).arbitrary(new Uint8Array(256)).done())
  const w = new Writer().u32(CMD.createPlayback).u32(1).spec({ format: 3, channels: 2, rate: RATE }).map([1, 2]).u32(NONE).string(null)
    .u32(NONE).bool(false).u32(LATENCY * RATE * BYTES).u32(NONE).u32(NONE).u32(NONE).cvolume([0x10000, 0x10000])
  for (let i = 0; i < 7; i++) w.bool(false)
  w.bool(false).bool(false).proplist(new Map()).bool(true).bool(false).bool(false).bool(false).bool(false).bool(false).bool(false).u8(0)
  send(w.done())
  let next = 100
  setInterval(() => {
    const now = Date.now()
    send(new Writer().u32(CMD.playbackLatency).u32(next++).u32(0).timeval(Math.floor(now / 1000), (now % 1000) * 1000).done())
  }, 500)
}
void play()
