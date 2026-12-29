// A stand-in for the host and the browser around the sound server, in Node: a Unix socket (and TCP) turned into the
// messages of the seam, and a clock in place of the AudioWorklet that mixes what is played and hums into the microphone.
/// <reference types="node" />
import { createServer, type Server, type Socket } from 'node:net'
import { rmSync } from 'node:fs'
import { SoundServer } from '../../src/sound/server/server.ts'
import { openRing, ringBell } from '../../src/sound/ring.ts'
import { mixVoice, capture, type Voice } from '../../src/sound/mix.ts'
import type { ToWorklet } from '../../src/sound/messages.ts'
import type { FromHost, ToHost } from '../../src/seams.ts'

export const RATE = 48000
export const LATENCY = 0.02
const MOST_QUANTA = Math.ceil(LATENCY * RATE / 128)

export interface Stand {
  server: SoundServer
  /** What left the mixer, one Float32Array of left samples a quantum. */
  played: Float32Array[]
  warnings: string[]
  close (): void
}

export interface StandOptions { socket?: string, tcp?: number, hum?: number, keep?: boolean, blocked?: boolean }

export async function stand (options: StandOptions): Promise<Stand> {
  const voices = new Map<number, Voice>()
  const played: Float32Array[] = []
  const warnings: string[] = []
  let bell: Int32Array | undefined
  let mic: ReturnType<typeof openRing> | undefined
  const worklet = (m: ToWorklet): void => {
    if (m.type === 'bell') bell = new Int32Array(m.buffer)
    else if (m.type === 'add') voices.set(m.id, { ring: openRing(m.buffer), frac: 0 })
    else if (m.type === 'remove') voices.delete(m.id)
    else mic = m.buffer === undefined ? undefined : openRing(m.buffer)
  }
  const server = new SoundServer({ worklet, page: () => {}, warn: t => { warnings.push(t) } })
  server.context(RATE, LATENCY, options.blocked === true ? 'blocked' : 'running')

  let at = performance.now(), phase = 0
  const clock = options.blocked === true ? undefined : setInterval(() => {
    // A late audio thread does not play faster to make up: it lets the time go. Without that, a stall of this process
    // (starting a client blocks it) empties rings in one burst that no client was given a chance to fill.
    const due = Math.floor((performance.now() - at) / 1000 * RATE / 128)
    const quanta = Math.min(due, MOST_QUANTA)
    at = due > quanta ? performance.now() : at + quanta * 128 / RATE * 1000
    for (let q = 0; q < quanta; q++) {
      const left = new Float32Array(128), right = new Float32Array(128)
      let wake = false
      for (const v of voices.values()) wake = mixVoice(v, left, right, RATE) || wake
      if (mic !== undefined) {
        const tone = Float32Array.from({ length: 128 }, () => 0.5 * Math.sin(phase += 2 * Math.PI * (options.hum ?? 440) / RATE))
        wake = capture(mic, [tone]) || wake
      }
      if (options.keep === true) played.push(left)
      if (wake && bell !== undefined) ringBell(bell)
    }
  }, 4)

  const servers: Server[] = []
  const sockets = new Set<Socket>()
  const listen = (where: string | number): Promise<void> => new Promise((resolve, reject) => {
    const channel = new MessageChannel()
    server.connect(channel.port1)
    const open = new Map<number, Socket>()
    let next = 0
    const tell = (m: FromHost): void => { channel.port2.postMessage(m) }
    channel.port2.onmessage = (event: MessageEvent<ToHost>) => {
      const m = event.data
      if (m.type === 'data') open.get(m.connection)?.write(m.bytes)
      else if (m.type === 'close') open.get(m.connection)?.end()
    }
    const net = createServer(socket => {
      const connection = next++
      open.set(connection, socket)
      sockets.add(socket)
      // As the daemon does on TCP: else a request waits some 40 ms for the last one to be acknowledged, and the stream runs dry.
      socket.setNoDelay(true)
      tell({ type: 'open', connection, pid: 1 })
      socket.on('data', bytes => { tell({ type: 'data', connection, bytes: new Uint8Array(bytes), files: [] }) })
      socket.on('error', () => {})
      socket.on('close', () => { open.delete(connection); sockets.delete(socket); tell({ type: 'close', connection }) })
    })
    net.on('error', reject)
    net.on('close', () => { channel.port1.close(); channel.port2.close() })
    servers.push(net)
    if (typeof where === 'number') net.listen(where, '127.0.0.1', () => { resolve() })
    else { rmSync(where, { force: true }); net.listen(where, () => { resolve() }) }
  })
  if (options.socket !== undefined) await listen(options.socket)
  if (options.tcp !== undefined) await listen(options.tcp)

  return {
    server,
    played,
    warnings,
    close () {
      if (clock !== undefined) clearInterval(clock)
      for (const s of sockets) s.destroy()
      for (const s of servers) s.close()
      server.close()
    },
  }
}
