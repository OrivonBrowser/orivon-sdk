// The display Worker of decoders.mjs: the real gpuSockets with its real decoder Workers, a renderer on the page's canvas,
// and, in the kernel's place, rings written by hand.
import { hello } from '../../src/display/hello.ts'
import { gpuSockets, LINGER_MS, type DecoderWorker } from '../../src/display/gpu.ts'
import { OP } from '../../src/display/gl/gen/ops.ts'
import { GET } from '../../src/display/gl/get-kinds.ts'
import { RING } from '../../src/display/gl/layout.ts'
import { createRenderer } from '../../src/display/render/index.ts'
import type { FromHost, ToHost } from '../../src/seams.ts'
import { RingWriter, SIZE, bits } from './ring-writer.ts'

/** What the Wayland server would keep: the frames by their connection, and who is told it is unseen. */
const frames = new Map<number, { count: number, pixel: string, at: number[] }>()
const watchers = new Map<number, (quiet: boolean) => void>()
const said: string[] = []
let alive = 0, started = 0
const colour = (bitmap: ImageBitmap): string => {
  const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D
  context.drawImage(bitmap, 0, 0, 1, 1)
  return Array.from(context.getImageData(0, 0, 1, 1).data).join()
}
let read = true
const gpu = gpuSockets({
  frames: {
    set (token, bitmap) {
      const high = Math.floor(token / 2 ** 32), seen = frames.get(high) ?? { count: 0, pixel: '', at: [] }
      seen.count++
      seen.at.push(performance.now())
      if (read) seen.pixel = colour(bitmap)
      bitmap.close()
      frames.set(high, seen)
    },
    watch (high, told) { watchers.set(high, told); return () => { watchers.delete(high) } },
  },
  log: text => { said.push(text) },
  workerUrl: '/gpu-worker.js',
  translatorUrl: '/naga.wasm',
  spawn: url => {
    const worker = new Worker(url, { type: 'module' })
    alive++; started++
    const end = worker.terminate.bind(worker)
    worker.terminate = () => { alive--; end() }
    return worker as unknown as DecoderWorker
  },
})

const wait = async (ms: number): Promise<void> => { await new Promise(resolve => setTimeout(resolve, ms)) }

class Program extends RingWriter {
  readonly port: MessagePort
  closed = false
  private connections = 0
  private frame = 0

  readonly id: number
  constructor (id: number) {
    super()
    this.id = id
    const channel = new MessageChannel()
    this.port = channel.port1
    this.port.onmessage = (event: MessageEvent<ToHost>) => { if (event.data.type === 'close') this.closed = true }
    gpu.connect(channel.port2, id)
  }

  private send (message: FromHost): void { this.port.postMessage(message) }

  async open (): Promise<this> {
    const connection = ++this.connections
    this.closed = false
    this.send({ type: 'open', connection, pid: 1 })
    this.send({ type: 'data', connection, bytes: new TextEncoder().encode(hello('gl')), files: [{ file: connection, kind: 'memory', size: RING.DATA_AT + SIZE, views: [{ memory: this.memory, address: 0, offset: 0, length: RING.DATA_AT + SIZE }] }] })
    const end = performance.now() + 10000
    while (Atomics.load(this.head, RING.STATE / 4) !== RING.READY) {
      if (this.closed || performance.now() > end) throw new Error(`program ${this.id} got no ring`)
      await wait(2)
    }
    return this
  }

  /** The high half of this connection's frame tokens. */
  get high (): number { return Atomics.load(this.head, RING.CONN / 4) >>> 0 }
  get unseen (): number { return Atomics.load(this.head, RING.UNSEEN / 4) }
  async swap (): Promise<void> { this.put(OP.Swap, 1, ++this.frame); await this.done() }
  async drawn (r: number, g: number): Promise<string> {
    this.clear(r, g); await this.swap()
    const end = performance.now() + 5000
    while ((frames.get(this.high)?.count ?? 0) === 0 && performance.now() < end) await wait(2)
    return frames.get(this.high)?.pixel ?? 'no frame'
  }
  end (): void { gpu.ended(this.id) }
}

/** A fragment shader that takes a driver a second or more. */
function slow (p: Program, name: number): void {
  const body = Array.from({ length: 8000 }, (_, i) => `c = sin(c * ${(i % 7) + 1}.0 + vec4(${i}.0)) + c.yzwx * 0.5;`).join('\n')
  const source = `precision highp float; uniform vec4 u; void main() { vec4 c = u; ${body} gl_FragColor = c; }`
  p.put(OP.glCreateProgram, name, 0)
  for (const [i, type, text] of [[1, 0x8b31, 'void main() { gl_Position = vec4(0.0); }'], [2, 0x8b30, source]] as const) {
    p.put(OP.glCreateShader, name + i, type)
    p.far(OP.glShaderSource, [name + i], new TextEncoder().encode(text))
    p.put(OP.glCompileShader, name + i)
    p.put(OP.glAttachShader, name, name + i)
  }
  p.put(OP.glLinkProgram, name)
  p.put(OP.glUseProgram, name)
}

type Case = [name: string, expected: unknown, run: (canvas: OffscreenCanvas) => Promise<unknown>]
const cases: Case[] = [
  ['eight programs draw with OpenGL in one page', Array.from({ length: 8 }, (_, i) => i % 2 === 0 ? '255,0,0,255' : '0,255,0,255').join(' '), async () => {
    const programs: Program[] = []
    for (let i = 0; i < 8; i++) { const p = await new Program(100 + i).open(); p.context(1); programs.push(p) }
    const seen: string[] = []
    for (const [i, p] of programs.entries()) seen.push(await p.drawn(i % 2 === 0 ? 1 : 0, i % 2))
    for (const p of programs) p.end()
    await wait(300)
    return seen.join(' ')
  }],
  ['a program that ends gives its Worker and contexts back', '0 0,255,0,255', async () => {
    const left = alive
    // Sixteen contexts are the page's; four programs take them all, end, and a fifth draws.
    for (let round = 0; round < 2; round++) {
      const programs: Program[] = []
      for (let i = 0; i < 4; i++) {
        const p = await new Program(200 + round * 10 + i).open()
        for (let c = 1; c <= 4; c++) p.context(c)
        await p.done(); programs.push(p)
      }
      for (const p of programs) p.end()
      await wait(300)
    }
    const last = await new Program(250).open()
    last.context(1)
    const seen = await last.drawn(0, 1)
    last.end(); await wait(300)
    return `${left} ${seen}`
  }],
  ['the page holds sixteen contexts and no more', 'refused', async () => {
    const programs: Program[] = []
    for (let i = 0; i < 5; i++) {
      const p = await new Program(300 + i).open()
      for (let c = 1; c <= 4; c++) p.context(c)
      await p.done(); programs.push(p)
    }
    await wait(50)
    const refused = said.some(t => t.includes('16 WebGL contexts'))
    for (const p of programs) p.end()
    await wait(300)
    return refused ? 'refused' : said.join(' | ')
  }],
  ['the screen keeps its context beside many programs', 'kept', async canvas => {
    let lost = false
    canvas.addEventListener('webglcontextlost', () => { lost = true })
    const renderer = createRenderer(canvas)
    const programs: Program[] = []
    for (let i = 0; i < 4; i++) {
      const p = await new Program(400 + i).open()
      for (let c = 1; c <= 4; c++) p.context(c)
      p.clear(0, 1); await p.done(); programs.push(p)
    }
    await wait(100)
    for (const p of programs) p.end()
    renderer.close()
    return lost ? 'lost' : 'kept'
  }],
  ['a decoder ends with its last connection and comes back with the next', '1 0 1 0,255,0,255', async () => {
    const p = await new Program(500).open()
    p.context(1); await p.done()
    const before = alive
    p.port.postMessage({ type: 'close', connection: 1 } satisfies FromHost)
    await wait(LINGER_MS + 1000)
    const after = alive
    await p.open()
    p.context(1)
    const seen = `${before} ${after} ${alive} ${await p.drawn(0, 1)}`
    p.end(); await wait(300)
    return seen
  }],
  ['a program hears that nothing it draws is seen', '1 0', async () => {
    const p = await new Program(600).open()
    p.context(1); await p.done()
    watchers.get(p.high)?.(true); await wait(100)
    const on = p.unseen
    watchers.get(p.high)?.(false); await wait(100)
    const seen = `${on} ${p.unseen}`
    p.end(); await wait(300)
    return seen
  }],
  // The card's own process compiles, and holds every context's drawing meanwhile: what a Worker for each program keeps
  // free is the display's thread, where Wayland, input and the bus are served.
  ['a program that waits on a long shader does not hold the display Worker', 'free', async () => {
    read = false
    const heavy = await new Program(700).open()
    heavy.context(1); await heavy.done()
    let last = performance.now(), worst = 0
    const timer = setInterval(() => { const now = performance.now(); worst = Math.max(worst, now - last); last = now }, 5)
    await wait(100)
    worst = 0
    const began = performance.now()
    slow(heavy, 10)
    heavy.put(OP.Get, GET.PROGRAM, 10, 0x8b82, 0, 0, 0)
    await heavy.done()
    const took = performance.now() - began
    clearInterval(timer)
    heavy.end(); await wait(300)
    read = true
    said.push(`measured: the shader took ${took.toFixed(0)} ms; the display Worker's longest pause meanwhile ${worst.toFixed(0)} ms`)
    return took > 200 && worst < took / 3 ? 'free' : `${worst.toFixed(0)} of ${took.toFixed(0)} ms`
  }],
]

onmessage = async (event: MessageEvent<OffscreenCanvas>) => {
  for (const [name, expected, run] of cases) {
    const seen = await run(event.data).catch((e: unknown) => String(e))
    postMessage({ name, ok: seen === expected, seen, expected })
  }
  for (const text of said) if (text.startsWith('measured')) postMessage({ note: text })
  postMessage('done')
}
