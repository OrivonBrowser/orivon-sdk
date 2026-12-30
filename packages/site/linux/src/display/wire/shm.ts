// wl_shm pools and buffers, and the other things a wl_buffer can be: one colour, or a frame of a
// graphics decoder.
import type { Content, MemoryView } from '../../seams.js'
import type { MemoryFile } from './client.js'
import { type WlBufferRequests, type WlShmPoolRequests, type WlShmRequests, wlBufferSend, wlShmError, wlShmSend } from './gen/core.js'
import type { OrivonFramesV1Requests, WpSinglePixelBufferManagerV1Requests } from './gen/surface.js'
import type { Resource } from './object.js'
import type { Server } from './server.js'

const ARGB = 0, XRGB = 1
/** A side of a decoder's frame. A buffer of the program's memory is bounded by its pool alone, as with libwayland:
 * refusing a large one would end Xwayland, and every X program with it; one too large for the card is not drawn. */
const MAX_SIDE = 16384
/** Bytes a pixel takes, by wl_shm format. */
const DEPTH = new Map([[ARGB, 4], [XRGB, 4], [0x34324241, 4], [0x34324258, 4], [0x36314752, 2], [0x34324752, 3], [0x34324742, 3], [0x30335241, 4], [0x30335258, 4], [0x30334241, 4], [0x30334258, 4], [0x48344241, 8], [0x48344258, 8]])

export class Buffer {
  private uses = 0
  private uploads = 0
  private gone = false
  private dead = false
  /** The graphics connection that drew it, for a frame. */
  drawnBy: number | undefined

  readonly resource: Resource
  readonly width: number
  readonly height: number
  private readonly make: () => Content | undefined
  private readonly dropped: () => void
  readonly load: () => void
  constructor (
    resource: Resource,
    width: number,
    height: number,
    make: () => Content | undefined,
    dropped: () => void = () => {},
    /** Asked when the buffer is attached, for content that must be fetched first. */
    load: () => void = () => {},
  ) {
    this.resource = resource
    this.width = width
    this.height = height
    this.make = make
    this.dropped = dropped
    this.load = load
    resource.implement<WlBufferRequests>({ destroy: () => {} }, this)
    resource.onDestroy(() => { this.gone = true; this.dead = true; this.check() })
  }

  /** The program destroyed it: its bytes may be anything from now on. */
  get destroyed (): boolean { return this.dead }

  content (): Content | undefined { return this.make() }

  /** A surface holds it. */
  busy (): void { this.uses++ }
  /** A surface no longer holds it: a buffer that was never read goes back to the program, at once or when `later` says. */
  unused (later?: (release: () => void) => void): void {
    if (--this.uses === 0 && this.uploads > 0) {
      if (later === undefined) this.release()
      else later(() => { if (this.uses === 0 && this.uploads > 0 && !this.dead) this.release() })
    }
    this.check()
  }

  uploadStarted (): void { this.uploads++ }
  uploaded (): void {
    if (this.uploads === 0) return
    this.uploads = 0
    this.release()
    this.check()
  }

  release (): void { this.uploads = 0; wlBufferSend.release(this.resource) }

  private check (): void {
    if (!this.gone || this.uses > 0) return
    this.gone = false
    this.dropped()
  }
}

class Pool {
  private buffers = 0
  private destroyed = false

  private readonly file: MemoryFile
  private size: number
  constructor (resource: Resource, file: MemoryFile, size: number, formats: readonly number[]) {
    this.file = file
    this.size = size
    file.hold()
    resource.implement<WlShmPoolRequests>({
      createBuffer: (id, offset, width, height, stride, format) => {
        const depth = DEPTH.get(format)
        if (depth === undefined || !formats.includes(format)) throw resource.error(wlShmError.invalidFormat, `format 0x${format.toString(16)}`)
        if (offset < 0 || width <= 0 || height <= 0 || stride < width * depth || offset + stride * height > this.size) {
          throw resource.error(wlShmError.invalidStride, `a buffer of ${width}x${height}, stride ${stride}, at ${offset} of ${this.size}`)
        }
        // A file the program wrote and never mapped has no view: its bytes are asked for at each attach.
        let copy: MemoryView[] = []
        let counted = false
        const views = (): MemoryView[] => this.file.views.length > 0 ? this.file.views : copy
        const load = (): void => {
          const length = stride * height
          if (this.file.views.length > 0 || this.file.size === 0) return
          if (!counted && !(counted = id.client.budget.copy(length))) {
            id.client.report('a buffer that was never mapped is too large to copy: it is shown black')
            return
          }
          const resume = id.client.wait()
          id.client.reads.view(this.file.file, offset, length, (got) => { copy = got; resume() })
        }
        this.buffers++
        new Buffer(id, width, height, () => ({ kind: 'pixels', views, offset, stride, width, height, format }), () => {
          if (counted) id.client.budget.copy(-stride * height)
          this.buffers--
          this.check()
        }, load)
      },
      destroy: () => {},
      resize: size => {
        if (size < this.size) throw resource.error(wlShmError.invalidFd, 'a pool only grows')
        this.size = size
      },
    })
    resource.onDestroy(() => { this.destroyed = true; this.check() })
  }

  private check (): void {
    if (this.destroyed && this.buffers === 0) this.file.release()
  }
}

export function shm (server: Server, resource: Resource): void {
  const formats = [...new Set([ARGB, XRGB, ...server.formats])]
  resource.implement<WlShmRequests>({
    createPool: (id, fd, size) => {
      if (size <= 0) {
        resource.client.discard(fd)
        throw resource.error(wlShmError.invalidStride, `a pool of ${size} bytes`)
      }
      const file = resource.client.memoryFile(fd)
      if (file === undefined) throw resource.error(wlShmError.invalidFd, 'the pool needs a memory file')
      new Pool(id, file, size, formats)
    },
    release: () => {},
  })
  for (const format of formats) wlShmSend.format(resource, format)
}

export function singlePixel (resource: Resource): void {
  resource.implement<WpSinglePixelBufferManagerV1Requests>({
    destroy: () => {},
    createU32RgbaBuffer: (id, r, g, b, a) => {
      const top = (v: number): number => v >>> 24
      const { memory, address, release } = resource.client.pixels.take([top(b), top(g), top(r), top(a)])
      const views: MemoryView[] = [{ memory, address, offset: 0, length: 4 }]
      new Buffer(id, 1, 1, () => ({ kind: 'pixels', views: () => views, offset: 0, stride: 4, width: 1, height: 1, format: ARGB }), release)
    },
  })
}

export function frames (server: Server, resource: Resource): void {
  resource.implement<OrivonFramesV1Requests>({
    createBuffer: (id, hi, lo, width, height) => {
      if (width <= 0 || height <= 0 || width > MAX_SIDE || height > MAX_SIDE) throw resource.error(0, `a frame of ${width}x${height}`)
      const token = hi * 2 ** 32 + lo
      let bitmap: ImageBitmap | undefined
      const buffer = new Buffer(id, width, height, () => {
        bitmap ??= server.frames.take(token)
        return bitmap === undefined ? undefined : { kind: 'bitmap', bitmap, width, height }
      }, () => { if (bitmap === undefined) server.frames.take(token)?.close() })
      buffer.drawnBy = hi
      // The commit that follows waits for a frame still on its way.
      if (!server.frames.has(token)) {
        const resume = resource.client.wait()
        server.frames.when(token, 2000, resume)
      }
    },
  })
}
