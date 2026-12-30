// What the pointer looks like, and the icon that follows it during a drag. A program's own cursor picture
// becomes the browser's cursor where it can, so that it moves without the canvas being drawn again.
import type { MemoryView } from '../../seams.js'
import type { Server } from './server.js'
import type { Surface } from './surface.js'
import type { Window } from './windows.js'

const MAX_NATIVE = 128

/** The picture of a small pixel buffer, unpremultiplied and divided by the surface's scale. */
function picture (surface: Surface): { data: Uint8ClampedArray<ArrayBuffer>, width: number, height: number } | undefined {
  const content = surface.buffer?.content()
  if (content?.kind !== 'pixels' || content.format > 1 || surface.transform !== 0) return undefined
  const scale = surface.scale
  const width = Math.floor(content.width / scale), height = Math.floor(content.height / scale)
  if (width < 1 || height < 1 || width > MAX_NATIVE || height > MAX_NATIVE) return undefined
  const end = content.offset + content.stride * content.height
  const view: MemoryView | undefined = content.views().find(v => v.offset <= content.offset && v.offset + v.length >= end)
  if (view === undefined) return undefined
  view.memory.grow(0)
  if (view.address + end - view.offset > view.memory.buffer.byteLength) return undefined
  const bytes = new Uint8Array(view.memory.buffer, view.address + content.offset - view.offset, content.stride * content.height)
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = y * scale * content.stride + x * scale * 4
      const alpha = content.format === 1 ? 255 : bytes[at + 3] ?? 0
      const k = alpha === 0 ? 0 : 255 / alpha
      data.set([(bytes[at + 2] ?? 0) * k, (bytes[at + 1] ?? 0) * k, (bytes[at] ?? 0) * k, alpha], (y * width + x) * 4)
    }
  }
  return { data, width, height }
}

export class Cursors {
  private window: Window | undefined
  private drag: Window | undefined
  private hotspot = { x: 0, y: 0 }
  private offset = { x: 0, y: 0 }
  private name: string | undefined
  private generation = 0
  /** A picture is being made: a program that changes it faster gets the newest when that one is done. */
  private making = false
  private again = false

  private readonly server: Server
  constructor (server: Server) {
    this.server = server
  }

  /** A CSS cursor: the frame's, or the one of cursor-shape. */
  shell (css: string): void {
    this.drop()
    this.say(css)
  }

  private say (css: string): void {
    this.generation++
    if (css === this.name) return
    this.name = css
    this.server.shell.cursor?.({ name: css })
  }

  private drop (): void {
    const window = this.window
    this.window = undefined
    if (window !== undefined) this.server.windows.remove(window)
  }

  /** wl_pointer.set_cursor. */
  surface (surface: Surface | null, hotspotX: number, hotspotY: number, error: () => Error): void {
    if (surface === null) {
      this.shell('none')
      return
    }
    if (!surface.is('cursor')) {
      surface.setRole('cursor', {
        name: 'cursor',
        committed: pending => {
          if (this.window?.surface !== surface) return
          this.hotspot = { x: this.hotspot.x - pending.offset.x, y: this.hotspot.y - pending.offset.y }
          queueMicrotask(() => { this.show() })
        },
      }, error)
      // A destroyed cursor surface leaves no cursor, as on Linux.
      surface.resource.onDestroy(() => { if (this.window?.surface === surface) this.shell('none') })
    }
    this.hotspot = { x: hotspotX, y: hotspotY }
    if (this.window?.surface !== surface) {
      this.drop()
      this.window = this.server.windows.create(surface, 'cursor')
      this.window.native = true
      this.server.windows.add(this.window)
    }
    surface.shown()
    this.show()
  }

  private show (): void {
    const window = this.window
    if (window === undefined) return
    const made = typeof createImageBitmap === 'function' && this.server.shell.cursor !== undefined ? picture(window.surface) : undefined
    if (made === undefined) {
      window.native = false
      this.say('none')
      this.moved()
      return
    }
    window.native = true
    if (this.making) { this.again = true; return }
    this.making = true
    const generation = ++this.generation
    const { x, y } = this.hotspot
    const next = (): void => {
      this.making = false
      if (this.again) { this.again = false; this.show() }
    }
    createImageBitmap(new ImageData(made.data, made.width, made.height)).then(image => {
      if (generation === this.generation) {
        this.name = undefined
        this.server.shell.cursor?.({ image, x, y })
      } else image.close()
      next()
    }, (error: unknown) => { this.server.report(`a cursor picture could not be made: ${String(error)}`); next() })
  }

  /** The icon of a drag, or none. */
  icon (surface: Surface | null, error: () => Error): void {
    const before = this.drag
    this.drag = undefined
    if (before !== undefined) this.server.windows.remove(before)
    if (surface === null) return
    if (!surface.is('drag')) {
      surface.setRole('drag', {
        name: 'drag',
        committed: pending => {
          this.offset = { x: this.offset.x + pending.offset.x, y: this.offset.y + pending.offset.y }
          this.moved()
          this.server.windows.changed()
        },
      }, error)
    }
    this.offset = { x: 0, y: 0 }
    this.drag = this.server.windows.create(surface, 'drag')
    this.server.windows.add(this.drag)
    surface.shown()
    this.moved()
  }

  moved (): void {
    const { x, y } = this.server.seat.pointer
    if (this.window !== undefined && !this.window.native) this.server.windows.move(this.window, x - this.hotspot.x, y - this.hotspot.y)
    if (this.drag !== undefined) this.server.windows.move(this.drag, x + this.offset.x, y + this.offset.y)
  }
}
