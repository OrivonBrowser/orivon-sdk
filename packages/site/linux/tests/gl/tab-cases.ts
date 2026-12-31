// What a program that talks to the decoder sees where the browser's own WebGL has a say. Each case is a ring written by
// hand, served by the real decoder in a Worker of a real tab (tab-cases.mjs), and answers what it saw.
import { Connection } from '../../src/display/gl/connection.ts'
import { OP } from '../../src/display/gl/gen/ops.ts'
import { GET, IS } from '../../src/display/gl/get-kinds.ts'
import { FROM_BUFFER, RING } from '../../src/display/gl/layout.ts'
import { taken } from '../../src/display/gl/memory.ts'
import { ALL, bits, GREEN, NOTHING, RingWriter, SPACE, SIZE } from './ring-writer.ts'

let connections = 0

class Program extends RingWriter {
  readonly said: string[] = []
  readonly pictures: ImageBitmap[] = []
  readonly told: string[] = []
  readonly connection: Connection

  constructor () {
    super()
    this.connection = new Connection(++connections, { memory: this.memory, address: 0, offset: 0, length: RING.DATA_AT + SIZE }, { set: (_, bitmap) => { this.pictures.push(bitmap) }, lost: text => { this.told.push(text) } }, t => { this.said.push(t) })
    void this.connection.run()
  }
}

const UNIFORM = 0x8a11, OF_GREEN = [0, 1, 0, 1], OF_RED = [1, 0, 0, 1]
const RED = '255,0,0,255'
/** A program that draws in the first four floats of a uniform block, which goes on with `rest`. */
function painted (rest: string): Program {
  const p = new Program()
  p.context(1)
  p.program(10, '#version 300 es\nin vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }',
    `#version 300 es\nprecision highp float; layout(std140) uniform Paint { vec4 paint; ${rest} }; out vec4 o; void main() { o = paint; }`)
  p.arrays(20, ALL)
  return p
}
const fill = (p: Program, floats: number[]): void => { p.far(OP.glBufferData, [UNIFORM, 0x88e8], new Float32Array(floats)) }
/** What a draw over red gives, and the error it leaves. */
async function drawn (p: Program): Promise<string> {
  p.clear(1, 0); p.put(OP.glDrawArrays, 4, 0, 3)
  const seen = await p.pixel()
  p.put(OP.Get, GET.ERROR, 0, 0, 0, 0, 0); await p.done()
  return `${seen} ${new Float64Array(p.memory.buffer, RING.REPLY_AT + 8, 1)[0]}`
}

/** The middle of a frame that was shown. */
async function shown (picture: ImageBitmap | undefined): Promise<string> {
  if (picture === undefined) return 'nothing'
  const flat = new OffscreenCanvas(picture.width, picture.height).getContext('2d')
  flat?.drawImage(picture, 0, 0)
  return Array.from(flat?.getImageData(1, 1, 1, 1).data ?? []).join()
}

type Case = [name: string, expected: unknown, run: (canvas: OffscreenCanvas) => Promise<unknown>]
export const cases: Case[] = [
  ['the arrays set on vertex array 0 are there when it is bound again', GREEN, async () => {
    const p = new Program()
    p.context(1); p.colour(10, 0, 1); p.arrays(20, ALL)
    p.put(OP.glBindVertexArray, 30); p.put(OP.glBindVertexArray, 0)
    p.clear(1, 0); p.put(OP.glDrawArrays, 4, 0, 3)
    const seen = await p.pixel(); p.connection.close(); return seen
  }],
  ['two contexts that share have a vertex array 0 each', GREEN, async () => {
    const p = new Program()
    p.context(1); p.colour(10, 0, 1); p.arrays(20, ALL)
    p.context(2, 1); p.arrays(21, NOTHING)
    p.current(1); p.clear(1, 0); p.put(OP.glDrawArrays, 4, 0, 3)
    const seen = await p.pixel(); p.connection.close(); return seen
  }],
  ['a context keeps its state when the one current before it is destroyed', GREEN, async () => {
    const p = new Program()
    p.context(1); p.put(OP.glClearColor, 0, bits(1), 0, bits(1))
    p.context(2, 1); p.put(OP.glClearColor, bits(1), 0, 0, bits(1))
    p.put(OP.DestroyContext, 2)
    p.current(1); p.put(OP.glClear, 0x4000)
    const seen = await p.pixel(); p.connection.close(); return seen
  }],
  ['a texture outlives the name an EGLImage of it was shown by', GREEN, async () => {
    const p = new Program()
    p.context(1)
    p.put(OP.glBindTexture, 0x0de1, 40); p.far(OP.glTexImage2D, [0x0de1, 0, 0x1908, 1, 1, 0, 0x1908, 0x1401], Uint8Array.of(0, 255, 0, 255))
    p.put(OP.ImageCreate, 1, 1, 40)
    p.put(OP.glBindTexture, 0x0de1, 41); p.put(OP.ImageTarget, 0x0de1, 1)
    p.far(OP.DeleteNamed, [IS.TEXTURE], Uint32Array.of(41))
    p.put(OP.glBindFramebuffer, 0x8d40, 50); p.put(OP.glFramebufferTexture2D, 0x8d40, 0x8ce0, 0x0de1, 40, 0)
    const at = SPACE - 16
    p.put(OP.glReadPixels, 0, 0, 1, 1, 0x1908, 0x1401, at, 4, 0); await p.done()
    const seen = Array.from(new Uint8Array(p.memory.buffer, at, 4)).join(); p.connection.close(); return seen
  }],
  ['a compressed image comes from a buffer as from memory', 0, async () => {
    const p = new Program()
    p.context(1)
    p.put(OP.Get, GET.EXTENSIONS, 0, 0, 0, 0, 0); p.put(OP.glBindTexture, 0x0de1, 40)
    p.put(OP.glBindBuffer, 0x88ec, 41); p.far(OP.glBufferData, [0x88ec, 0x88e4], new Uint8Array(16))
    p.put(OP.glCompressedTexImage2D, 0x0de1, 0, 0x83f1, 4, 4, 0, FROM_BUFFER, 8, 8)
    // Refused where the level was never made.
    p.put(OP.glBindBuffer, 0x88ec, 0); p.far(OP.glCompressedTexSubImage2D, [0x0de1, 0, 0, 0, 4, 4, 0x83f1], new Uint8Array(8))
    p.put(OP.Get, GET.ERROR, 0, 0, 0, 0, 0); await p.done()
    const error = new Float64Array(p.memory.buffer, RING.REPLY_AT + 8, 1)[0]
    p.connection.close(); return error
  }],
  ['a fifth context that shares nothing joins an earlier one and both draw', `${GREEN} ${RED} shares`, async () => {
    const p = new Program()
    for (let id = 1; id <= 5; id++) p.context(id)
    await p.done()
    const fifth = p.said.some(t => t.includes('shares the objects')) ? 'shares' : p.said.join(' ')
    p.current(5); p.clear(1, 0)
    const red = await p.pixel()
    p.current(1); p.clear(0, 1)
    const green = await p.pixel(); p.connection.close(); return `${green} ${red} ${fifth}`
  }],
  ['framebuffer 1 of a context is not framebuffer 1 of one that shares with it', `${GREEN} ${RED}`, async () => {
    const p = new Program()
    const target = (texture: number): void => {
      p.put(OP.glBindTexture, 0x0de1, texture); p.far(OP.glTexImage2D, [0x0de1, 0, 0x1908, 4, 4, 0, 0x1908, 0x1401], new Uint8Array(64))
      p.put(OP.glBindFramebuffer, 0x8d40, 1); p.put(OP.glFramebufferTexture2D, 0x8d40, 0x8ce0, 0x0de1, texture, 0)
    }
    p.context(1); target(1); p.clear(0, 1)
    p.context(2, 1); target(2); p.clear(1, 0)
    p.current(1); const first = await p.pixel()
    p.current(2); const second = await p.pixel(); p.connection.close(); return `${first} ${second}`
  }],
  ['contexts that share nothing keep the objects of one name apart in one WebGL context', `${GREEN} 0`, async () => {
    const p = new Program()
    p.context(1); p.colour(1, 0, 1); p.arrays(1, ALL)
    for (let id = 2; id <= 5; id++) p.context(id)
    p.colour(1, 1, 0); p.arrays(1, NOTHING); p.put(OP.DestroyContext, 5)
    p.current(1); const seen = await drawn(p); p.connection.close(); return seen
  }],
  ['what a program draws from its own memory is not seen by a context that shares with it', `${GREEN} 0`, async () => {
    const p = new Program(), own = 0x7fff0000
    p.context(1); p.colour(1, 0, 1); p.arrays(own, ALL)
    p.context(2, 1); p.arrays(own, NOTHING)
    p.current(1); const seen = await drawn(p); p.connection.close(); return seen
  }],
  ['a multisampled window drawn by two contexts is read, shown and read in part', `${GREEN} ${GREEN} 4 0`, async () => {
    const p = new Program()
    for (const [id, share] of [[1, 0], [2, 1]] as const) { p.put(OP.CreateContext, id, share, 3, 1, 1, 1, 4); p.put(OP.SurfaceSize, id, 4, 4, 1); p.current(id) }
    const ask = async (kind: number, what: number): Promise<number> => { p.put(OP.Get, kind, what, 0, 0, 0, 0); await p.done(); return new Float64Array(p.memory.buffer, RING.REPLY_AT + 8, 1)[0] as number }
    p.clear(0, 1); const drawn = await p.pixel(), samples = await ask(GET.PARAM, 0x80a9)
    p.put(OP.Swap, 2, 1); await p.done()
    p.current(1); p.clear(0, 1); p.put(OP.Swap, 1, 2); await p.done()
    const seen = await shown(p.pictures.at(-1)), error = await ask(GET.ERROR, 0)
    p.connection.close(); return `${drawn} ${seen} ${samples} ${error}`
  }],
  ['feedback writes into a buffer that a switched-off input points at, which points there after', `0 ${GREEN}`, async () => {
    const p = new Program(), VARYING = '#version 300 es\nin vec2 a; out vec2 at; void main() { at = vec2(float((gl_VertexID & 1) * 4 - 1), float((gl_VertexID & 2) * 2 - 1)); gl_Position = vec4(a, 0.0, 1.0); gl_PointSize = 1.0; }'
    p.context(1); p.program(1, VARYING, '#version 300 es\nprecision highp float; out vec4 o; void main() { o = vec4(1.0); }')
    p.far(OP.glTransformFeedbackVaryings, [1, 0x8c8c], new TextEncoder().encode('at')); p.put(OP.glLinkProgram, 1); p.put(OP.glUseProgram, 1)
    p.arrays(1, NOTHING); p.put(OP.glDisableVertexAttribArray, 0); p.put(OP.glBindBuffer, 0x8892, 0)
    p.put(OP.glBindBufferBase, 0x8c8e, 0, 1)
    p.put(OP.glEnable, 0x8c89); p.put(OP.glBeginTransformFeedback, 0); p.put(OP.glDrawArrays, 0, 0, 3); p.put(OP.glEndTransformFeedback); p.put(OP.glDisable, 0x8c89)
    p.put(OP.Get, GET.ERROR, 0, 0, 0, 0, 0); await p.done(); const error = new Float64Array(p.memory.buffer, RING.REPLY_AT + 8, 1)[0]
    p.colour(5, 0, 1); p.put(OP.glEnableVertexAttribArray, 0); p.clear(1, 0); p.put(OP.glDrawArrays, 4, 0, 3)
    const seen = await p.pixel(); p.connection.close(); return `${error} ${seen}`
  }],
  ['a framebuffer with pictures of two sizes is refused, and said', `${0x8cd9} true`, async () => {
    const p = new Program()
    p.context(1); p.put(OP.glBindFramebuffer, 0x8d40, 1)
    for (const [i, side] of [4, 8].entries()) {
      p.put(OP.glBindTexture, 0x0de1, i + 1); p.put(OP.glTexStorage2D, 0x0de1, 1, 0x8058, side, side); p.put(OP.glFramebufferTexture2D, 0x8d40, 0x8ce0 + i, 0x0de1, i + 1, 0)
    }
    p.put(OP.Get, GET.FRAMEBUFFER_STATUS, 0x8d40, 0, 0, 0, 0); await p.done()
    const status = new Float64Array(p.memory.buffer, RING.REPLY_AT + 8, 1)[0]
    p.connection.close(); return `${status} ${p.said.some(t => t.includes('different sizes'))}`
  }],
  ['images past the bound of the card are refused with GL_OUT_OF_MEMORY, and fit again once deleted', `0 ${0x505} 0`, async () => {
    const p = new Program()
    p.context(1)
    const error = async (): Promise<number> => { p.put(OP.Get, GET.ERROR, 0, 0, 0, 0, 0); await p.done(); return new Float64Array(p.memory.buffer, RING.REPLY_AT + 8, 1)[0] as number }
    // 512 MiB each, of a bound of 2 GiB that the screen's own buffers take a little of: three fit.
    const big = (name: number): void => { p.put(OP.glBindTexture, 0x0de1, name); p.put(OP.glTexStorage2D, 0x0de1, 1, 0x8814, 8192, 4096) }
    for (let i = 0; i < 3; i++) big(40 + i)
    const three = await error()
    big(43)
    const fourth = await error()
    p.far(OP.DeleteNamed, [IS.TEXTURE], Uint32Array.of(40, 43))
    big(44)
    const again = await error()
    p.connection.close(); return `${three} ${fourth} ${again}`
  }],
  ['a program whose context was lost makes a new one and draws again', `lost ${GREEN}`, async () => {
    const p = new Program()
    p.context(1); p.clear(1, 0); await p.done()
    p.connection.current?.gl.getExtension('WEBGL_lose_context')?.loseContext()
    await new Promise(resolve => setTimeout(resolve, 50))
    p.put(OP.Swap, 1, 1); const swapped = await p.done()
    p.put(OP.DestroyContext, 1); p.context(2); p.clear(0, 1)
    const seen = await p.pixel(); p.connection.close(); return `${swapped === 0 ? 'lost' : 'kept'} ${seen}`
  }],
  ['the person is told of a program that lost its graphics and does not begin again, and of no other', '1 0', async () => {
    const lose = async (anew: boolean): Promise<number> => {
      const p = new Program()
      p.context(1); p.clear(1, 0); await p.done()
      p.connection.current?.gl.getExtension('WEBGL_lose_context')?.loseContext()
      p.put(OP.Swap, 1, 1); await p.done(); p.put(OP.Swap, 1, 2); await p.done()
      if (anew) { p.put(OP.DestroyContext, 1); p.context(2); p.clear(0, 1); p.put(OP.Swap, 2, 3); await p.done() }
      await new Promise(resolve => setTimeout(resolve, 3500))
      p.connection.close(); return p.told.length
    }
    return `${await lose(false)} ${await lose(true)}`
  }],
  // A card may count this block as 32 bytes, as Mesa does; SwiftShader counts 20.
  ['a uniform block is read from a buffer as long as the C structure of it', `${GREEN} 0`, async () => {
    const p = painted('float last;')
    p.put(OP.glBindBufferBase, UNIFORM, 0, 21); fill(p, [...OF_GREEN, 0])
    const seen = await drawn(p); p.connection.close(); return seen
  }],
  ['a uniform block is read as far as its buffer goes, and again when the buffer is filled anew', `${GREEN} 0, 255,0,0,255 0, ${GREEN} 0`, async () => {
    const p = painted('vec4 more[8];'), seen: string[] = []
    p.put(OP.glBindBufferBase, UNIFORM, 0, 21); fill(p, OF_GREEN); seen.push(await drawn(p))
    fill(p, OF_RED); seen.push(await drawn(p))
    p.far(OP.glBufferSubData, [UNIFORM, 0], new Float32Array(OF_GREEN)); seen.push(await drawn(p))
    p.connection.close(); return seen.join(', ')
  }],
  ['a uniform block is read from a range that is shorter than it, at the end of a buffer', `${GREEN} 0, 255,0,0,255 0, 16`, async () => {
    const p = painted('vec4 more[8];'), seen: string[] = []
    p.put(OP.glBindBuffer, UNIFORM, 21); fill(p, [...OF_RED, ...new Array<number>(60).fill(0), ...OF_GREEN])
    p.put(OP.glBindBufferRange, UNIFORM, 0, 21, 256, 16); seen.push(await drawn(p))
    p.put(OP.glBindBufferRange, UNIFORM, 0, 21, 0, 16); seen.push(await drawn(p))
    p.put(OP.Get, GET.INDEXED, 0x8a2a, 0, 0, 0, 0); await p.done(); seen.push(String(new Float64Array(p.memory.buffer, RING.REPLY_AT + 8, 1)[0]))
    p.connection.close(); return seen.join(', ')
  }],
  ['a buffer first used for indices backs a uniform block that is longer', `${GREEN} 0`, async () => {
    const p = painted('vec4 more[8];')
    p.put(OP.glBindBuffer, 0x8893, 21); p.far(OP.glBufferData, [0x8893, 0x88e4], new Float32Array(OF_GREEN))
    p.put(OP.glBindBufferBase, UNIFORM, 0, 21)
    const seen = await drawn(p); p.connection.close(); return seen
  }],
  ['a range bound before its data is there reads the data once it is', `0,0,0,0 0, ${GREEN} 0`, async () => {
    const p = painted('vec4 more[8];'), seen: string[] = []
    p.put(OP.glBindBuffer, UNIFORM, 21); p.put(OP.glBindBufferRange, UNIFORM, 0, 21, 256, 16); seen.push(await drawn(p))
    fill(p, [...new Array<number>(64).fill(0), ...OF_GREEN]); seen.push(await drawn(p))
    p.connection.close(); return seen.join(', ')
  }],
  ['a copy into a buffer that was made longer reaches its other copy with no error', `${GREEN} 0, ${GREEN} 0`, async () => {
    const p = painted('vec4 more[8];'), seen: string[] = []
    p.put(OP.glBindBuffer, 0x8893, 21); p.far(OP.glBufferData, [0x8893, 0x88e4], new Float32Array(OF_RED))
    p.put(OP.glBindBufferBase, UNIFORM, 0, 21); await drawn(p)
    p.put(OP.glBindBuffer, 0x8f36, 22); p.far(OP.glBufferData, [0x8f36, 0x88e4], new Float32Array(OF_GREEN))
    p.put(OP.glCopyBufferSubData, 0x8f36, UNIFORM, 0, 0, 16); seen.push(await drawn(p))
    // Read through the copy that is for indices.
    p.put(OP.glBindBuffer, 0x8893, 21)
    const at = SPACE - 32
    p.put(OP.glMapBufferRange, 0x8893, 0, 16, at); await p.done()
    const read = Array.from(new Float32Array(p.memory.buffer, at, 4)).join() === OF_GREEN.join() ? GREEN : 'stale'
    p.put(OP.Get, GET.ERROR, 0, 0, 0, 0, 0); await p.done()
    seen.push(`${read} ${new Float64Array(p.memory.buffer, RING.REPLY_AT + 8, 1)[0]}`)
    p.connection.close(); return seen.join(', ')
  }],
  ['a buffer kept twice and made longer gives its share of the card back when deleted', 0, async () => {
    const p = painted('vec4 more[8];')
    await p.done()
    const before = taken()
    p.put(OP.glBindBuffer, 0x8893, 21); p.far(OP.glBufferData, [0x8893, 0x88e4], new Float32Array(OF_GREEN))
    p.put(OP.glBindBufferBase, UNIFORM, 0, 21); await drawn(p)
    p.far(OP.DeleteNamed, [IS.BUFFER], Uint32Array.of(21)); await p.done()
    const kept = taken() - before
    p.connection.close(); return kept
  }],
  ['a range at the card\'s own alignment is not asked about at every draw', `${GREEN} 0, 0`, async () => {
    const p = painted('vec4 more[8];')
    await p.done()
    const gl = p.connection.current?.gl as WebGL2RenderingContext
    const align = gl.getParameter(gl.UNIFORM_BUFFER_OFFSET_ALIGNMENT) as number
    const data = new Float32Array(align / 4 + 64)
    data.set(OF_GREEN, align / 4)
    p.put(OP.glBindBuffer, UNIFORM, 21); p.far(OP.glBufferData, [UNIFORM, 0x88e8], data)
    let asked = 0
    const ask = gl.getIndexedParameter.bind(gl)
    gl.getIndexedParameter = (name: number, index: number): unknown => { if (name === 0x8a2a) asked++; return ask(name, index) }
    p.put(OP.glBindBufferRange, UNIFORM, 0, 21, align, 256)
    const seen = await drawn(p); await drawn(p)
    p.connection.close(); return `${seen}, ${asked}`
  }],
  ['what is done in WebGL\'s place is said, once, with the call', 'said once said once', async () => {
    const p = painted('vec4 more[8];')
    p.put(OP.glBindBuffer, 0x8893, 21); p.far(OP.glBufferData, [0x8893, 0x88e4], new Float32Array(OF_GREEN))
    p.put(OP.glBindBufferBase, UNIFORM, 0, 21); await drawn(p); await drawn(p)
    const times = (part: string): string => p.said.filter(t => t.includes(part)).length === 1 ? 'said once' : JSON.stringify(p.said)
    const seen = `${times('glDraw*: a uniform block is longer')} ${times('glBindBuffer*: one buffer')}`
    p.connection.close(); return seen
  }],
]

onmessage = async (event: MessageEvent<OffscreenCanvas>) => {
  for (const [name, expected, run] of cases) {
    const seen = await run(event.data).catch((e: unknown) => String(e))
    postMessage({ name, ok: seen === expected, seen, expected })
  }
  postMessage('done')
}
