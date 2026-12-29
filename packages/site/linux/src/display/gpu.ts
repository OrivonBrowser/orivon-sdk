// The socket named by ORIVON_GPU, as the display Worker sees it: each program that connects gets a decoder Worker of its
// own (decoder/), its messages are passed on, and the frames that come back go to the Wayland server.

import type { FromHost, ToHost } from '../seams.js'
import { BYTES, Budget, SLOTS } from './budget.js'
import { HIGHS, type FromDecoder, type ToDecoder } from './decoder/protocol.js'
import { tokenHigh } from './gl/server.js'
import type { Source } from './vk/adapter.js'

export interface Gpu {
  connect: (port: MessagePort, program: number) => void
  ended: (program: number) => void
  close: () => void
}

/** Where the Wayland server keeps frames for their buffers. */
export interface Kept {
  /** `gone` is called once a commit has taken the frame, or newer ones have pushed it out. */
  set: (token: number, bitmap: ImageBitmap, gone: () => void) => void
  watch: (high: number, told: (quiet: boolean) => void) => () => void
}

export interface DecoderWorker {
  onmessage: ((event: MessageEvent<FromDecoder>) => void) | null
  onerror: ((event: ErrorEvent) => void) | null
  postMessage (message: ToDecoder, transfer?: Transferable[]): void
  terminate (): void
}

export interface GpuOptions {
  frames: Kept
  log: (text: string) => void
  workerUrl: string
  translatorUrl: string
  /** Asked at a program's first Vulkan connection, never for OpenGL ES: a host that asks a person answers with a promise. */
  gpu?: () => Source
  /** Takes a probe's frame into the context that composes, and says whether its colour arrived. */
  takes?: (bitmap: ImageBitmap) => boolean | undefined
  spawn?: (url: string) => DecoderWorker
}

/** How long a decoder with no connection is kept: a program looks for a device more than once as it starts. */
export const LINGER_MS = 1000
const END_MS = 2000

interface Decoder {
  worker: DecoderWorker
  slot: number
  highs: Set<number>
  watched: Map<number, () => void>
  connections: Set<number>
  linger?: ReturnType<typeof setTimeout> | undefined
  over: boolean
}

export function gpuSockets (options: GpuOptions): Gpu {
  const { frames, log, gpu = () => (navigator as Navigator & { gpu?: GPU }).gpu } = options
  const spawn = options.spawn ?? ((url: string): DecoderWorker => new Worker(url, { type: 'module', name: 'gpu' }))
  const budget = new SharedArrayBuffer(BYTES)
  const slots = new Set<number>()
  const decoders = new Map<MessagePort, Decoder>()
  const programs = new Map<number, MessagePort[]>()
  const highs = (d: Decoder): number[] => Array.from({ length: HIGHS }, () => {
    const high = tokenHigh()
    d.highs.add(high)
    return high
  })

  const drop = (port: MessagePort, d: Decoder, now: boolean): void => {
    if (d.over) return
    d.over = true
    clearTimeout(d.linger)
    decoders.delete(port)
    for (const stop of d.watched.values()) stop()
    let done = false
    const finish = (): void => {
      if (done) return
      done = true
      d.worker.terminate()
      Budget.reclaim(budget, d.slot)
      slots.delete(d.slot)
    }
    if (now) { finish(); return }
    // It gives its contexts and devices back itself; one that is stuck is ended from here.
    const timer = setTimeout(finish, END_MS)
    d.worker.onmessage = event => { if (event.data.type === 'ended') { clearTimeout(timer); finish() } }
    d.worker.postMessage({ type: 'end' })
  }

  const heard = (port: MessagePort, d: Decoder, message: FromDecoder): void => {
    switch (message.type) {
      case 'host': {
        const sent: ToHost = message.message
        if (sent.type === 'close') {
          d.connections.delete(sent.connection)
          if (d.connections.size === 0) d.linger = setTimeout(() => { drop(port, d, false) }, LINGER_MS)
        }
        port.postMessage(sent)
        break
      }
      case 'frame':
        if (!d.highs.has(Math.floor(message.token / 2 ** 32))) { message.bitmap.close(); break }
        frames.set(message.token, message.bitmap, () => { if (!d.over) d.worker.postMessage({ type: 'shown', token: message.token }) })
        break
      case 'watch':
        if (d.highs.has(message.high)) d.watched.set(message.high, frames.watch(message.high, on => { d.worker.postMessage({ type: 'unseen', high: message.high, on }) }))
        break
      case 'unwatch': d.watched.get(message.high)?.(); d.watched.delete(message.high); break
      case 'gpu-ask': void Promise.resolve(gpu()).then(got => { if (!d.over) d.worker.postMessage({ type: 'gpu', allowed: got !== undefined }) }); break
      case 'more-highs': if (d.highs.size < 4096) d.worker.postMessage({ type: 'highs', highs: highs(d) }); break
      case 'probe': {
        const got = options.takes?.(message.bitmap)
        message.bitmap.close()
        d.worker.postMessage({ type: 'probed', id: message.id, arrived: got ?? null })
        break
      }
      case 'log': log(message.text); break
      case 'ended': break
    }
  }

  const start = (port: MessagePort): Decoder | undefined => {
    let slot = 0
    while (slots.has(slot)) slot++
    if (slot >= SLOTS) { log(`orivon-gl: ${SLOTS} programs use the graphics card at once, which is all a page holds`); return undefined }
    let worker: DecoderWorker
    try { worker = spawn(options.workerUrl) } catch (error) {
      log(`orivon-gl: no Worker for a program's graphics: ${String(error)}`)
      return undefined
    }
    slots.add(slot)
    const d: Decoder = { worker, slot, highs: new Set(), watched: new Map(), connections: new Set(), over: false }
    decoders.set(port, d)
    worker.onmessage = event => { heard(port, d, event.data) }
    worker.onerror = event => {
      log(`orivon-gl: a program's graphics Worker failed: ${event.message || 'it did not load'}`)
      for (const connection of d.connections) port.postMessage({ type: 'close', connection } satisfies ToHost)
      drop(port, d, true)
    }
    worker.postMessage({ type: 'start', translatorUrl: options.translatorUrl, highs: highs(d), budget, slot, takes: options.takes !== undefined })
    return d
  }

  const receive = (port: MessagePort, message: FromHost): void => {
    let d = decoders.get(port)
    const files = message.type === 'data' ? message.files : []
    if (message.type === 'open') {
      d ??= start(port)
      if (d === undefined) { port.postMessage({ type: 'close', connection: message.connection } satisfies ToHost); return }
      clearTimeout(d.linger)
      d.connections.add(message.connection)
    }
    if (d === undefined) {
      for (const f of files) {
        if (f.kind === 'pipe') f.port.close()
        port.postMessage({ type: 'release', file: f.file } satisfies ToHost)
      }
      return
    }
    d.worker.postMessage({ type: 'from', message }, files.flatMap(f => f.kind === 'pipe' ? [f.port] : []))
  }

  const ended = (program: number): void => {
    for (const port of programs.get(program) ?? []) {
      const d = decoders.get(port)
      if (d !== undefined) drop(port, d, false)
      port.close()
    }
    programs.delete(program)
  }

  return {
    connect (port, program) {
      port.onmessage = (event: MessageEvent<FromHost>) => { receive(port, event.data) }
      programs.set(program, [...programs.get(program) ?? [], port])
    },
    ended,
    close () { for (const program of [...programs.keys()]) ended(program) },
  }
}
