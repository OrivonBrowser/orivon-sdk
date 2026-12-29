// What the renderer does beyond putting pixels in place: bitmaps, lost contexts, split buffers, and doing no more than needed.
import type { SurfaceState } from '../../src/seams.ts'
import { TITLE_HEIGHT } from '../../src/display/render/index.ts'
import { reference } from './reference.ts'
import { BACKGROUND, difference, pixels, screen, show } from './screen.ts'
import { ARGB, World, XRGB, pattern } from './world.ts'

const empty = (id: number, size: { width: number, height: number }, content: SurfaceState['content']): SurfaceState =>
  ({ id, content, size, scale: 1, transform: 0, damage: [], input: undefined, opaque: [], below: [], above: [] })

async function bitmapOf (width: number, height: number, colour: string): Promise<ImageBitmap> {
  const canvas = new OffscreenCanvas(width, height)
  const pen = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D
  pen.fillStyle = colour
  pen.fillRect(0, 0, width / 2, height)
  return await createImageBitmap(canvas)
}

/** A bitmap with a see-through half is laid over what is under it, the right way up, and closed when replaced. */
async function bitmaps (): Promise<Record<string, unknown>> {
  const target = screen(40, 30)
  const world = new World()
  world.picture(1, 40, 30, () => [200, 200, 200, 255], XRGB)
  world.window(1, 1, 0, 0)
  const first = await bitmapOf(20, 10, 'rgba(255, 0, 0, 0.5)')
  let uploads = 0
  target.renderer.surface(empty(2, { width: 20, height: 10 }, { kind: 'bitmap', bitmap: first, width: 20, height: 10 }), () => { uploads++ })
  world.window(2, 2, 4, 6, { geometry: { x: 0, y: 0, width: 20, height: 10 } })
  show(target, world)
  const at = (x: number, y: number): number[] => { const i = (y * 40 + x) * 4; return [...pixels(target).subarray(i, i + 3)] }
  const blended = at(5, 7)
  const clear = at(20, 7)
  const second = await bitmapOf(20, 10, 'rgb(0, 0, 255)')
  target.renderer.surface(empty(2, { width: 20, height: 10 }, { kind: 'bitmap', bitmap: second, width: 20, height: 10 }), () => { uploads++ })
  target.renderer.flush()
  const replaced = at(5, 7)
  const closed = first.width === 0
  target.renderer.drop(2)
  const dropped = second.width === 0
  target.renderer.close()
  return { blended, clear, replaced, closed, dropped, uploads }
}

/** After a lost context the canvas comes back the same, read again from the program's memory. */
async function lostContext (): Promise<Record<string, unknown>> {
  const target = screen(100, 80)
  const world = new World()
  world.picture(1, 60, 40, pattern(1), XRGB)
  world.window(1, 1, 10, 30, { decorated: true })
  show(target, world)
  const before = pixels(target)
  const gl = target.canvas.getContext('webgl2') as WebGL2RenderingContext
  const trick = gl.getExtension('WEBGL_lose_context')
  if (!trick) return { supported: false }
  const event = (name: string): Promise<void> => new Promise((done) => { target.canvas.addEventListener(name, () => { done() }, { once: true }) })
  const lost = event('webglcontextlost')
  trick.loseContext()
  await lost
  let released = false
  target.renderer.surface({ ...(world.surfaces.get(1) as SurfaceState), damage: [] }, () => { released = true })
  target.renderer.flush()
  await new Promise((done) => setTimeout(done, 50))
  const back = event('webglcontextrestored')
  trick.restoreContext()
  await back
  target.renderer.flush()
  const found = difference(pixels(target), before, 100, 0)
  target.renderer.close()
  return { supported: true, released, differing: found.count }
}

/** A buffer mapped in two pieces, in a memory that grows between two frames. */
function splitAndGrown (): Record<string, unknown> {
  const world = new World()
  world.picture(1, 30, 20, pattern(4), ARGB)
  const picture = world.pictures.get(1) as { address: number, stride: number }
  const length = picture.stride * 20
  const cut = 7 * picture.stride + 10
  const elsewhere = 1 << 20
  while (world.memory.buffer.byteLength < elsewhere + length) world.memory.grow(16)
  new Uint8Array(world.memory.buffer).copyWithin(elsewhere, picture.address + cut, picture.address + length)
  const second = (): void => { new Uint8Array(world.memory.buffer, picture.address + cut, length - cut).fill(0) }
  const state = world.surfaces.get(1) as SurfaceState
  if (state.content?.kind === 'pixels') {
    const { memory } = world
    const offset = state.content.offset
    state.content.views = () => [{ memory, address: picture.address, offset, length: cut }, { memory, address: elsewhere, offset: offset + cut, length: length - cut }]
  }
  world.window(1, 1, 2, 3)
  const target = screen(40, 30)
  const want = reference(world, 40, 30, 1, BACKGROUND)
  second()
  show(target, world)
  const split = difference(pixels(target), want, 40, 1).count
  // Buffers made after the memory grew are read too.
  world.memory.grow(64)
  world.picture(1, 30, 20, pattern(5), XRGB)
  show(target, world)
  const grown = difference(pixels(target), reference(world, 40, 30, 1, BACKGROUND), 40, 0).count
  target.renderer.close()
  return { split, grown, warnings: target.warnings }
}

/** Nothing is drawn while nothing changes, only what changed is drawn, and nothing that is hidden. */
function economy (): Record<string, unknown> {
  const world = new World()
  world.picture(1, 1920, 1080, () => [10, 20, 30, 255], XRGB)
  world.window(1, 1, 0, 0, { maximized: true })
  const target = screen(1920, 1080)
  const { renderer } = target
  let frames = 0
  renderer.onFrame = () => { frames++ }
  show(target, world)
  const stats = (): { frames: number, quads: number, pixels: number, uploadedBytes: number } => ({ ...renderer.stats })
  const grew = (run: () => void): Record<string, number> => {
    const before = stats()
    const ticks = frames
    run()
    const after = stats()
    return { frames: after.frames - before.frames, quads: after.quads - before.quads, pixels: after.pixels - before.pixels, bytes: after.uploadedBytes - before.uploadedBytes, ticks: frames - ticks }
  }
  const state = world.surfaces.get(1) as SurfaceState
  const idle = grew(() => { renderer.flush() })
  const commitOnly = grew(() => { renderer.surface({ ...state, damage: [] }, () => {}); renderer.flush() })
  const small = grew(() => { renderer.surface({ ...state, damage: [{ x: 100, y: 200, width: 200, height: 40 }] }, () => {}); renderer.flush() })
  world.picture(2, 200, 100, pattern(2), XRGB)
  world.picture(3, 300, 200, pattern(3), XRGB)
  world.window(2, 2, 100, 100)
  world.window(3, 3, 50, 50)
  show(target, world)
  const hidden = grew(() => { renderer.surface({ ...(world.surfaces.get(2) as SurfaceState), damage: [{ x: 0, y: 0, width: 200, height: 100 }] }, () => {}); renderer.flush() })
  const full = (rounds: number): number => {
    const start = performance.now()
    for (let i = 0; i < rounds; i++) { renderer.surface({ ...state, damage: [{ x: 0, y: 0, width: 1920, height: 1080 }] }, () => {}); renderer.flush() }
    pixels({ ...target, canvas: target.canvas })
    return (performance.now() - start) / rounds
  }
  world.windows.length = 1
  renderer.windows(world.windows)
  renderer.flush()
  const oneWindow = grew(() => { renderer.surface({ ...state, damage: [{ x: 0, y: 0, width: 1920, height: 1080 }] }, () => {}); renderer.flush() })
  full(3)
  const millisecondsAFrame = full(30)
  renderer.close()
  return { idle, commitOnly, small, hidden, oneWindow, millisecondsAFrame }
}

/** Points on a frame, a shadow, an input region, a popup and a subsurface. */
function pointing (): Record<string, unknown> {
  const world = new World()
  world.picture(1, 200, 100, pattern(1), XRGB, { above: [{ surface: 2, x: 150, y: 50 }] })
  world.picture(2, 30, 30, pattern(2), XRGB)
  world.picture(3, 80, 60, pattern(3), ARGB, { input: [{ x: 10, y: 10, width: 40, height: 30 }] })
  world.picture(4, 16, 16, pattern(4), ARGB)
  world.window(1, 1, 100, 100, { decorated: true })
  world.window(3, 3, 120, 120, { role: 'popup', parent: 1 })
  world.window(4, 4, 140, 140, { role: 'cursor' })
  const target = screen(640, 480)
  show(target, world)
  const hit = (x: number, y: number): unknown => target.renderer.hit(x, y) ?? null
  const out = {
    client: hit(105, 110), popup: hit(135, 135), aroundThePopup: hit(122, 122), child: hit(260, 160),
    title: hit(150, 100 - TITLE_HEIGHT + 10), close: hit(295, 90), maximize: hit(265, 90), topEdge: hit(150, 71), corner: hit(303, 203), left: hit(96, 150), nothing: hit(10, 10)
  }
  const dark = (x: number, y: number): boolean => { const i = (y * 640 + x) * 4; return difference(pixels(target).subarray(i, i + 4), new Uint8Array([51, 102, 153, 255]), 1, 2).count === 0 }
  const drawn = { bar: !dark(150, 85), side: !dark(99, 150), beyond: dark(96, 150), above: dark(150, 100 - TITLE_HEIGHT - 2) }
  // A window that fills the canvas has no frame.
  world.windows = [world.windows[0] as (typeof world.windows)[number]]
  Object.assign(world.windows[0] as object, { x: 0, y: 0, maximized: true })
  target.renderer.windows(world.windows)
  target.renderer.flush()
  const maximized = hit(50, 5)
  target.renderer.close()
  return { ...out, drawn, maximized }
}

/** A content no program may have is refused with a line on the console, and its buffer is still given back. */
function refused (): Record<string, unknown> {
  const target = screen(40, 30)
  const world = new World()
  world.picture(1, 16, 16, pattern(1), XRGB)
  const state = world.surfaces.get(1) as SurfaceState
  const content = state.content as Extract<SurfaceState['content'], { kind: 'pixels' }>
  let released = 0
  for (const wrong of [{ stride: 8 }, { width: 1 << 20 }, { format: 7 }, { offset: -4 }, { height: 0 }]) {
    target.renderer.surface({ ...state, content: { ...content, ...wrong } }, () => { released++ })
  }
  // Addresses that lie outside the memory read as nothing, and end nothing.
  target.renderer.surface({ ...state, content: { ...content, views: () => [{ memory: world.memory, address: 2 ** 31, offset: content.offset, length: 1024 }] } }, () => { released++ })
  target.renderer.windows([])
  target.renderer.flush()
  target.renderer.close()
  return { released, warnings: target.warnings }
}

/** Commits that come before the frame is drawn: the first is read at once, of the rest only the newest, when it is drawn. */
function faster (): Record<string, unknown> {
  const world = new World()
  world.picture(1, 200, 100, pattern(1), XRGB)
  world.window(1, 1, 0, 0, { maximized: true })
  const target = screen(200, 100)
  const { renderer } = target
  show(target, world)
  const state = world.surfaces.get(1) as SurfaceState
  const content = state.content as Extract<SurfaceState['content'], { kind: 'pixels' }>
  // Two more buffers of the same size, as a program with three of them has.
  const buffers = [2, 3, 4].map((n) => { world.picture(n, 200, 100, pattern(n), XRGB); return (world.surfaces.get(n) as SurfaceState).content as typeof content })
  const released: number[] = []
  const commit = (n: number, damage: { x: number, y: number, width: number, height: number }): void => {
    renderer.surface({ ...state, content: buffers[n] as typeof content, damage: [damage] }, () => { released.push(n) })
  }
  const before = renderer.stats.uploadedBytes
  commit(0, { x: 0, y: 0, width: 10, height: 10 })
  const atOnce = [...released]
  commit(1, { x: 20, y: 0, width: 10, height: 10 })
  commit(2, { x: 40, y: 0, width: 10, height: 10 })
  const skipped = [...released]
  renderer.flush()
  const bytes = renderer.stats.uploadedBytes - before
  // It committed more than once in that frame: now even the first of a frame waits for it.
  commit(0, { x: 0, y: 0, width: 10, height: 10 })
  const fast = [...released]
  renderer.flush()
  // Once a frame again, for long enough: read at once.
  for (let i = 0; i < 8; i++) { commit(1, { x: 0, y: 0, width: 10, height: 10 }); renderer.flush() }
  released.length = 4
  commit(1, { x: 0, y: 0, width: 10, height: 10 })
  const paced = [...released]
  commit(2, { x: 0, y: 0, width: 10, height: 10 })
  renderer.drop(1)
  const dropped = [...released]
  renderer.close()
  return { atOnce, skipped, bytes, fast, paced, dropped }
}

export const behaviour = { bitmaps, lostContext, splitAndGrown, economy, pointing, refused, faster }
