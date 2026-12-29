// The renderer of the display Worker: windows on one canvas, drawn with WebGL2 only when something changed.
import type { Rect, Renderer, SurfaceState, WindowState } from '../../seams.js'
import { again } from '../again.js'
import { changes, type Drawn } from './changes.js'
import { Hold } from './hold.js'
import { covered } from './covered.js'
import { hit, type Hit } from './hit.js'
import { Painter } from './painter.js'
import { scene, type Screen } from './scene.js'
import { Surfaces } from './surfaces.js'
import { takes } from './takes.js'
import { fault, type Uploads } from './texture.js'
import { TitleBars } from './titlebar.js'

export { BUTTON_WIDTH, Edge, TITLE_HEIGHT } from './frame.js'
export type { Hit } from './hit.js'

export interface Options {
  background?: readonly [number, number, number]          // where no window is, each from 0 to 1
  requestFrame?: (callback: (time: number) => void) => void
  warn?: (text: string) => void
}

export interface Stats { frames: number, quads: number, pixels: number, uploadedBytes: number }

export interface CanvasRenderer extends Renderer {
  seen (on: boolean): void                                // false where the page is not looked at: nothing is read or drawn
  unseen (surface: number): boolean                       // nothing of it is on the screen
  read (surface: number): void                            // reads what was left unread of it, and says `uploaded`
  takes (bitmap: ImageBitmap): boolean | undefined        // a probe's frame: did its colour arrive here
  onSeen: () => void                                      // the surfaces that are seen changed
  hit (x: number, y: number): Hit | undefined
  flush (time?: number): void                             // draws the frame that is due, now
  readonly stats: Stats
  close (): void
}

const WINDOWS = 1024
const CONTEXT: WebGLContextAttributes = { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true }

/** Waits, before a renderer is made on `canvas`, for a browser that cannot give it a context yet. */
export async function contextReady (canvas: OffscreenCanvas, waits = again()): Promise<void> {
  // Without this a context that is lost here would never come back.
  const keep = (event: Event): void => { event.preventDefault() }
  canvas.addEventListener('webglcontextlost', keep)
  try {
    await waits(() => {
      const gl = canvas.getContext('webgl2', CONTEXT)
      return gl !== null && !gl.isContextLost() ? gl : undefined
    })
  } finally {
    canvas.removeEventListener('webglcontextlost', keep)
  }
}

export function createRenderer (canvas: OffscreenCanvas, options: Options = {}): CanvasRenderer {
  const context = canvas.getContext('webgl2', CONTEXT)
  if (!context) throw new Error('this browser gives the display no WebGL2: windows cannot be drawn')
  const gl: WebGL2RenderingContext = context
  const background = options.background ?? [0.2, 0.22, 0.25]
  const requestFrame = options.requestFrame ?? ((callback) => { requestAnimationFrame(callback) })
  const said = new Set<string>()
  const warn = (text: string): void => {
    if (said.has(text) || said.size > 100) return
    said.add(text)
    ;(options.warn ?? ((line) => { console.warn(line) }))(`display: ${text}`)
  }
  const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
  const uploads: Uploads = { gl, limit, bytes: 0, warn }
  const surfaces = new Surfaces(uploads)
  const bars = new TitleBars(gl)
  let painter = new Painter(gl)
  let windows: readonly WindowState[] = []
  let screen: Screen = { width: canvas.width, height: canvas.height, scale: 1 }
  let drawn = new Map<string, Drawn>()
  let redraw = true
  let due = false
  let closed = false
  let frames = 0
  let looked = true
  let hidden = new Set<number>()
  // What waits to be read, and what is told once it was.
  const waiting = new Map<number, (() => void)[]>()

  const read = (id: number): void => {
    hold.flush(id)
    const told = waiting.get(id)
    waiting.delete(id)
    try { surfaces.read(id) } finally { for (const uploaded of told ?? []) uploaded() }
  }
  const take = (state: SurfaceState, uploaded: () => void): void => {
    const later = !looked || hidden.has(state.id)
    let kept = false
    // The buffer is given back even when it could not be read: a program must never wait for one forever.
    try {
      surfaces.set(state, !later)
      if (later && surfaces.unread(state.id)) {
        waiting.set(state.id, [...(waiting.get(state.id) ?? []).slice(-63), uploaded])
        kept = true
      }
    } finally {
      if (!kept) {
        if (!later) { for (const older of waiting.get(state.id) ?? []) older(); waiting.delete(state.id) }
        uploaded()
      }
    }
  }
  const hold = new Hold(take, (content) => fault(content, limit) !== undefined)
  const look = (): void => {
    const next = covered(windows, (id) => surfaces.get(id)?.state, screen)
    if (next.size === hidden.size && [...next].every((id) => hidden.has(id))) return
    hidden = next
    renderer.onSeen()
  }

  const tick = (time: number): void => {
    if (!due || closed || !looked) return
    due = false
    look()
    // The buffer is given back even when it could not be read: a program must never wait for one forever.
    hold.flush()
    for (const id of [...waiting.keys()]) if (!hidden.has(id)) read(id)
    if (!gl.isContextLost()) draw()
    hold.drawn()
    renderer.onFrame(time)
  }
  const schedule = (): void => {
    if (due || closed || !looked) return
    due = true
    requestFrame(tick)
  }
  const draw = (): void => {
    // The canvas is resized here and not earlier: resizing empties it, and an empty frame must never be seen.
    const width = Math.min(limit, Math.max(1, Math.round(screen.width * screen.scale)))
    const height = Math.min(limit, Math.max(1, Math.round(screen.height * screen.scale)))
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; redraw = true }
    const items = scene(windows, surfaces, bars, screen)
    const next = changes(drawn, items, surfaces)
    drawn = next.drawn
    const rects: Rect[] = redraw ? [{ x: 0, y: 0, width, height }] : next.rects
    redraw = false
    for (const item of items) if (item.surface !== undefined) { const s = surfaces.get(item.surface); if (s) s.changed = [] }
    if (rects.length === 0) return
    frames++
    painter.paint(items, rects, width, height, background)
  }

  const lost = (event: Event): void => { event.preventDefault() }
  const restored = (): void => {
    bars.forget()
    painter = Object.assign(new Painter(gl), { quads: painter.quads, pixels: painter.pixels })
    surfaces.restore()
    drawn = new Map()
    redraw = true
    schedule()
  }
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', restored)

  const renderer: CanvasRenderer = {
    onFrame: () => {},
    onSeen: () => {},
    surface (state: SurfaceState, uploaded: () => void): void {
      // A surface nobody sees is not paced: what was held of it is noted first, then this.
      if (!looked || hidden.has(state.id)) { hold.flush(state.id); take(state, uploaded) } else hold.surface(state, uploaded)
      schedule()
    },
    drop (surface: number): void { hold.drop(surface); surfaces.drop(surface); waiting.delete(surface); hidden.delete(surface); schedule() },
    seen (on: boolean): void {
      if (on === looked) return
      looked = on
      if (!on) { due = false; renderer.onSeen(); return }
      // Nothing is known to be covered until the next frame has looked.
      hidden = covered(windows, (id) => surfaces.get(id)?.state, screen)
      for (const id of [...waiting.keys()]) if (!hidden.has(id)) read(id)
      redraw = true
      renderer.onSeen()
      schedule()
    },
    unseen: (surface) => !looked || hidden.has(surface),
    read,
    takes: (bitmap) => takes(gl, bitmap),
    windows (back: readonly WindowState[]): void {
      windows = back.slice(-WINDOWS).map((window) => ({ ...window, geometry: { ...window.geometry } }))
      schedule()
    },
    hit: (x, y) => hit(windows, (id) => surfaces.get(id)?.state, screen, x, y),
    resize (width: number, height: number, scale: number): void {
      if (!(width > 0 && height > 0 && scale > 0 && Number.isFinite(width * height * scale))) return
      screen = { width, height, scale }
      redraw = true
      schedule()
    },
    flush: (time = performance.now()) => { tick(time) },
    get stats () { return { frames, quads: painter.quads, pixels: painter.pixels, uploadedBytes: uploads.bytes } },
    close (): void {
      closed = true
      hold.flush()
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', restored)
      surfaces.clear()
      waiting.clear()
      bars.keep(new Set())
    }
  }
  return renderer
}
