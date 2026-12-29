// The AudioWorklet processor: it holds the rings the server hands it and mixes them. It allocates nothing while it plays.
import { openRing, ringBell, type Ring } from '../ring.ts'
import { mixVoice, capture, type Voice } from '../mix.ts'
import type { ToWorklet } from '../messages.ts'

declare const sampleRate: number
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor (name: string, ctor: new () => AudioWorkletProcessor): void

class OrivonSound extends AudioWorkletProcessor {
  private readonly voices = new Map<number, Voice>()
  private bell: Int32Array | undefined
  private mic: Ring | undefined

  constructor () {
    super()
    this.port.onmessage = (event: MessageEvent<{ server: MessagePort }>) => {
      event.data.server.onmessage = (m: MessageEvent<ToWorklet>) => { this.take(m.data) }
    }
  }

  private take (message: ToWorklet): void {
    if (message.type === 'bell') this.bell = new Int32Array(message.buffer)
    else if (message.type === 'add') this.voices.set(message.id, { ring: openRing(message.buffer), frac: 0 })
    else if (message.type === 'remove') this.voices.delete(message.id)
    else this.mic = message.buffer === undefined ? undefined : openRing(message.buffer)
  }

  process (inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const [left, right] = outputs[0]!
    let wake = false
    for (const voice of this.voices.values()) wake = mixVoice(voice, left!, right ?? left!, sampleRate) || wake
    if (this.mic !== undefined && inputs[0] !== undefined) wake = capture(this.mic, inputs[0]) || wake
    if (wake && this.bell !== undefined) ringBell(this.bell)
    return true
  }
}

registerProcessor('orivon-sound', OrivonSound)
