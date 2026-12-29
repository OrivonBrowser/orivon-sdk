// What each surface currently shows: its state, its texture and what changed since the last frame.
import type { Rect, SurfaceState } from '../../seams.js'
import { add } from './rect.js'
import { fault, keyOf, makeTexture, upload, type Texture, type Uploads } from './texture.js'

const SURFACES = 4096
const RECTS = 16

export interface Surface {
  state: SurfaceState
  texture: Texture | undefined
  changed: Rect[] | 'all'    // in content pixels, since the last frame
  stale: Rect[] | 'all' | undefined   // damaged and not yet read, while nobody sees it
}

export class Surfaces {
  private readonly all = new Map<number, Surface>()
  private readonly uploads: Uploads

  constructor (uploads: Uploads) { this.uploads = uploads }

  get (id: number): Surface | undefined { return this.all.get(id) }

  /** Takes a new state and reads what changed of its content; with `read` false it only notes it, for `read` later. */
  set (state: SurfaceState, read = true): void {
    let surface = this.all.get(state.id)
    if (!surface) {
      if (this.all.size >= SURFACES) { this.uploads.warn(`more than ${SURFACES} surfaces: the rest are not shown`); return }
      surface = { state: { ...state, content: undefined }, texture: undefined, changed: 'all', stale: undefined }
      this.all.set(state.id, surface)
    }
    const before = surface.state.content
    let content = state.content
    const wrong = content && fault(content, this.uploads.limit)
    if (wrong) {
      this.uploads.warn(wrong)
      if (content?.kind === 'bitmap') content.bitmap.close()
      content = undefined
    }
    surface.state = { ...state, content, input: state.input?.slice(), opaque: state.opaque.slice(0, RECTS), damage: state.damage }
    if (before?.kind === 'bitmap' && (content?.kind !== 'bitmap' || content.bitmap !== before.bitmap)) before.bitmap.close()
    if (!content) { this.forget(surface); surface.stale = undefined; return }
    const fresh = surface.texture?.key !== keyOf(content) || (before !== undefined && keyOf(before) !== keyOf(content))
    if (!fresh && content.kind === 'bitmap' && before?.kind === 'bitmap' && before.bitmap === content.bitmap) return
    const rects: Rect[] = []
    for (const rect of state.damage) add(rects, rect, RECTS)
    // A new bitmap without damage is a whole new frame; pixels without damage have not changed.
    const all = fresh || (content.kind === 'bitmap' && rects.length === 0)
    if (!all && rects.length === 0) return
    if (all || surface.stale === 'all') surface.stale = 'all'
    else {
      surface.stale ??= []
      for (const rect of rects) add(surface.stale, rect, RECTS)
    }
    if (read) this.read(state.id)
  }

  /** Reads into the texture what was damaged and not yet read. */
  read (id: number): void {
    const surface = this.all.get(id)
    const content = surface?.state.content
    const stale = surface?.stale
    if (!surface || !content || stale === undefined) return
    surface.stale = undefined
    if (this.uploads.gl.isContextLost()) { surface.texture = undefined; surface.changed = 'all'; return }
    let all = stale === 'all'
    if (surface.texture?.key !== keyOf(content)) {
      this.forget(surface)
      surface.texture = makeTexture(this.uploads, content)
      all = true
    }
    upload(this.uploads, surface.texture, content, all ? 'all' : stale as Rect[])
    if (all) surface.changed = 'all'
    else if (surface.changed !== 'all') for (const rect of stale as Rect[]) add(surface.changed, rect, RECTS)
  }

  /** Whether something of it waits to be read. */
  unread (id: number): boolean { return this.all.get(id)?.stale !== undefined }

  drop (id: number): void {
    const surface = this.all.get(id)
    if (!surface) return
    if (surface.state.content?.kind === 'bitmap') surface.state.content.bitmap.close()
    this.forget(surface)
    this.all.delete(id)
  }

  /** After a lost context: every texture is made again and read from the programs' memory. */
  restore (): void {
    for (const surface of this.all.values()) {
      surface.texture = undefined
      surface.changed = 'all'
      surface.stale = undefined
      const content = surface.state.content
      if (!content) continue
      // A bitmap that did not survive the loss stays blank until the program draws again.
      if (content.kind === 'bitmap' && content.bitmap.width === 0) continue
      surface.texture = makeTexture(this.uploads, content)
      upload(this.uploads, surface.texture, content, 'all')
    }
  }

  clear (): void { for (const id of [...this.all.keys()]) this.drop(id) }

  private forget (surface: Surface): void {
    if (surface.texture) this.uploads.gl.deleteTexture(surface.texture.handle)
    surface.texture = undefined
  }
}
