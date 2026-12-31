// The socket named by ORIVON_GPU, as the display Worker sees it: each process that connects gets a decoder Worker of its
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
  /** Closes the frames of `high` that nothing took. */
  discard?: (high: number) => void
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
  /** What the person is to read: a program draws no more. */
  lost?: (text: string) => void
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
/** The processes of one program that draw at once: each has a Worker, one of the page's SLOTS. */
export const DECODERS_A_PROGRAM = 8

interface Decoder {
  worker: DecoderWorker
  slot: number
  highs: Set<number>
  watched: Map<number, () => void>
  connections: Set<number>
  linger?: ReturnType<typeof setTimeout> | undefined
  over: boolean
  /** Ends the Worker at once, and gives back its slot and what it held. */
  finish: () => void
  port: Port
}

/** A port is a program with all it started: they share its sockets. Each process among them has a decoder of its
 *  own. `index` names the program in the shared counts while it has a Worker. */
interface Port { decoders: Map<number, Decoder>, pids: Map<number, number>, index?: number | undefined, running: number }

export function gpuSockets (options: GpuOptions): Gpu {
  const { frames, log, gpu = () => (navigator as Navigator & { gpu?: GPU }).gpu } = options
  const spawn = options.spawn ?? ((url: string): DecoderWorker => new Worker(url, { type: 'module', name: 'gpu' }))
  const budget = new SharedArrayBuffer(BYTES)
  const slots = new Set<number>()
  const ports = new Map<MessagePort, Port>()
  const workers = new Set<Decoder>()
  const indexes = new Set<number>()
  const programs = new Map<number, MessagePort[]>()
  const highs = (d: Decoder): number[] => Array.from({ length: HIGHS }, () => {
    const high = tokenHigh()
    d.highs.add(high)
    return high
  })

  const drop = (d: Decoder, now: boolean): void => {
    if (d.over) return
    d.over = true
    clearTimeout(d.linger)
    for (const own of ports.values()) for (const [pid, each] of own.decoders) if (each === d) own.decoders.delete(pid)
    for (const stop of d.watched.values()) stop()
    for (const high of d.highs) frames.discard?.(high)
    if (now) { d.finish(); return }
    // It gives its contexts and devices back itself; one that is stuck is ended from here.
    const timer = setTimeout(() => { d.finish() }, END_MS)
    d.worker.onmessage = event => { if (event.data.type === 'ended') { clearTimeout(timer); d.finish() } }
    d.worker.postMessage({ type: 'end' })
  }

  const heard = (port: MessagePort, d: Decoder, message: FromDecoder): void => {
    switch (message.type) {
      case 'host': {
        const sent: ToHost = message.message
        if (sent.type === 'close') {
          // A connection may be said to close twice: one timer, set by the close that took the last one away.
          d.port.pids.delete(sent.connection)
          if (d.connections.delete(sent.connection) && d.connections.size === 0) {
            clearTimeout(d.linger)
            d.linger = setTimeout(() => { drop(d, false) }, LINGER_MS)
          }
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
      case 'lost': options.lost?.(message.text); break
      case 'ended': break
    }
  }

  /** Makes room where a Worker is only kept: one that is ending, else one with no connection, of `own` or of any. */
  const makeRoom = (own?: Port): void => {
    const gone = [...workers].find(d => (own === undefined || d.port === own) && (d.over || d.connections.size === 0))
    if (gone === undefined) return
    if (gone.over) gone.finish()
    else drop(gone, true)
  }

  const start = (port: MessagePort, pid: number): Decoder | undefined => {
    const own = ports.get(port)
    if (own === undefined) return undefined
    while (own.running >= DECODERS_A_PROGRAM) {
      const before = own.running
      makeRoom(own)
      if (own.running === before) { log(`orivon-gl: ${DECODERS_A_PROGRAM} processes of one program use the graphics card at once, which is all one program gets`); return undefined }
    }
    if (slots.size >= SLOTS) makeRoom()
    let slot = 0
    while (slots.has(slot)) slot++
    if (slot >= SLOTS) { log(`orivon-gl: ${SLOTS} processes use the graphics card at once, which is all a page holds`); return undefined }
    let worker: DecoderWorker
    try { worker = spawn(options.workerUrl) } catch (error) {
      log(`orivon-gl: no Worker for a program's graphics: ${String(error)}`)
      return undefined
    }
    slots.add(slot)
    let index = own.index
    if (index === undefined) {
      index = 0
      while (indexes.has(index)) index++
      indexes.add(own.index = index)
    }
    own.running++
    const program = index
    let done = false
    const d: Decoder = {
      worker, slot, highs: new Set(), watched: new Map(), connections: new Set(), over: false, port: own,
      finish () {
        if (done) return
        done = true
        worker.terminate()
        Budget.reclaim(budget, slot, program)
        slots.delete(slot)
        workers.delete(d)
        if (--own.running === 0) { indexes.delete(program); own.index = undefined }
      },
    }
    workers.add(d)
    own.decoders.set(pid, d)
    worker.onmessage = event => { heard(port, d, event.data) }
    worker.onerror = event => {
      log(`orivon-gl: a program's graphics Worker failed: ${event.message || 'it did not load'}`)
      for (const connection of d.connections) port.postMessage({ type: 'close', connection } satisfies ToHost)
      drop(d, true)
    }
    worker.postMessage({ type: 'start', translatorUrl: options.translatorUrl, highs: highs(d), budget, slot, program, takes: options.takes !== undefined })
    return d
  }

  const receive = (port: MessagePort, message: FromHost): void => {
    const own = ports.get(port)
    if (own === undefined) return
    // About a memory file, which any of them may hold.
    if (message.type === 'mapped' || message.type === 'resized' || message.type === 'bytes') {
      for (const d of own.decoders.values()) d.worker.postMessage({ type: 'from', message })
      return
    }
    const files = message.type === 'data' ? message.files : []
    if (message.type === 'open') own.pids.set(message.connection, message.pid)
    const pid = own.pids.get(message.connection)
    let d = pid === undefined ? undefined : own.decoders.get(pid)
    if (message.type === 'open') {
      d ??= start(port, message.pid)
      if (d === undefined) { own.pids.delete(message.connection); port.postMessage({ type: 'close', connection: message.connection } satisfies ToHost); return }
      clearTimeout(d.linger)
      d.connections.add(message.connection)
    }
    if (message.type === 'close') own.pids.delete(message.connection)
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
      for (const d of [...ports.get(port)?.decoders.values() ?? []]) drop(d, false)
      ports.delete(port)
      port.close()
    }
    programs.delete(program)
  }

  return {
    connect (port, program) {
      ports.set(port, { decoders: new Map(), pids: new Map(), running: 0 })
      port.onmessage = (event: MessageEvent<FromHost>) => { receive(port, event.data) }
      programs.set(program, [...programs.get(program) ?? [], port])
    },
    ended,
    close () { for (const program of [...programs.keys()]) ended(program) },
  }
}
