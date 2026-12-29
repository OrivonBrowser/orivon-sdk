// The display Worker's part of the probe as main.ts has it: the renderer, and the GPU sockets that try a
// frame in the renderer's context. `?own` leaves the decoder to make a context of its own.
import { hello } from '../../../src/display/hello.ts'
import { gpuSockets } from '../../../src/display/gpu.ts'
import { createRenderer } from '../../../src/display/render/index.ts'
import type { FromHost, ToHost } from '../../../src/seams.ts'
import { OP, RING } from '../../../src/display/vk/wire.ts'

const query = new URL(location.href).searchParams
const renderer = createRenderer(new OffscreenCanvas(640, 480))
// As in a page: the display has drawn its first frame before a program speaks.
renderer.resize(640, 480, 1)
renderer.flush()
const said: string[] = []
const gpu = gpuSockets({
  frames: { set: (_token, bitmap) => { bitmap.close() }, watch: () => () => {} },
  log: text => { said.push(text) },
  workerUrl: '/decoder.js',
  translatorUrl: '/naga.wasm',
  ...(query.has('own') ? {} : { takes: (bitmap: ImageBitmap) => renderer.takes(bitmap) }),
})

/** One program: it says "vk" with a ring, asks what the card can, and is timed until the answer. */
addEventListener('message', () => {
  const memory = new WebAssembly.Memory({ initial: 64, maximum: 64, shared: true })
  const head = new Int32Array(memory.buffer, 0, RING.headerBytes / 4)
  head.set([RING.magic, RING.version, RING.apiVk, RING.bytes])
  const { port1, port2 } = new MessageChannel()
  port2.onmessage = (_event: MessageEvent<ToHost>) => {}
  gpu.connect(port1, 1)
  const views = [{ memory, address: 0, offset: 0, length: RING.fileBytes }]
  const send = (message: FromHost): void => { port2.postMessage(message) }
  const started = performance.now()
  send({ type: 'open', connection: 1, pid: 1 })
  send({ type: 'data', connection: 1, bytes: new TextEncoder().encode(hello('vk')), files: [{ file: 1, kind: 'memory', size: RING.fileBytes, views }] })
  new Uint32Array(memory.buffer, RING.dataAt).set([OP.hello, 8])
  Atomics.store(head, RING.head / 4, 8)
  Atomics.notify(head, RING.head / 4)
  const wait = (): void => {
    if (Atomics.load(head, RING.tail / 4) !== 8 && performance.now() - started < 20_000) { setTimeout(wait, 1); return }
    const reply = new Uint32Array(memory.buffer, RING.replyAt, 59)
    postMessage({ ms: performance.now() - started, status: reply[0], devices: reply[57], said })
    gpu.close()
  }
  wait()
})
