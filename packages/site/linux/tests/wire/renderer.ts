// A renderer that draws nothing: it keeps what it was told, gives a frame shortly after a change (or, with no frame time, only
// when `frame` is called, so that a test is not at the mercy of a busy machine) and finds the surface under a point from the
// window list.
import type { Renderer, SurfaceState, WindowState } from '../../src/seams.js'

export class StandInRenderer implements Renderer {
  readonly surfaces = new Map<number, SurfaceState>()
  list: readonly WindowState[] = []
  log: string[] = []
  uploads = 0
  size = { width: 0, height: 0, scale: 1 }
  onFrame: (time: number) => void = () => {}
  private due = false

  // null, not undefined: undefined would take the default.
  private readonly frameMs: number | null
  constructor (frameMs: number | null = 16) {
    this.frameMs = frameMs
  }

  surface (state: SurfaceState, uploaded: () => void): void {
    this.surfaces.set(state.id, state)
    if (state.content !== undefined) this.uploads++
    uploaded()
    this.schedule()
  }

  drop (surface: number): void { this.surfaces.delete(surface); this.schedule() }
  windows (back: readonly WindowState[]): void { this.list = back; this.schedule() }
  resize (width: number, height: number, scale: number): void { this.size = { width, height, scale }; this.schedule() }

  hit (x: number, y: number): ReturnType<Renderer['hit']> {
    for (const window of [...this.list].reverse()) {
      if (window.role === 'cursor' || window.role === 'drag') continue
      const state = this.surfaces.get(window.surface)
      if (state === undefined) continue
      const local = { x: x - window.x + window.geometry.x, y: y - window.y + window.geometry.y }
      if (window.decorated && x >= window.x && x < window.x + window.geometry.width && y >= window.y - 30 && y < window.y) {
        return { window: window.id, surface: window.surface, ...local, part: x >= window.x + window.geometry.width - 30 ? 'close' : 'title' }
      }
      if (local.x >= 0 && local.y >= 0 && local.x < state.size.width && local.y < state.size.height) return { window: window.id, surface: window.surface, ...local, part: 'client' }
    }
    return undefined
  }

  /** Runs the frame that is due now. */
  frame (time = performance.now()): void {
    this.due = false
    this.onFrame(time)
  }

  private schedule (): void {
    if (this.due || this.frameMs === null) return
    this.due = true
    setTimeout(() => { if (this.due) this.frame() }, this.frameMs)
  }
}
