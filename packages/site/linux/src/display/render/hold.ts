// A surface that commits again before the frame is drawn has its newest content read when the frame is made, so that a
// program that draws faster than the screen costs one upload a frame. The first commit of a frame is read at once, so that
// its buffer goes back without waiting; a surface that committed more than once in the frame before is held from the
// first.
import type { Content, SurfaceState } from '../../seams.js'
import { add } from './rect.js'

const RECTS = 16
/** A hidden tab draws no frame: what is held is read anyway, so that no program waits for its buffer for ever. */
const LONGEST = 100
/** How many frames with one commit make a surface paced again: a busy machine gives a fast one such a frame now and then. */
const PATIENCE = 8

interface Held { state: SurfaceState, release: (() => void)[] }

const same = (a: Content, b: Content): boolean =>
  a.kind === 'bitmap' ? b.kind === 'bitmap' && a.bitmap === b.bitmap : b.kind === 'pixels' && a.views === b.views && a.offset === b.offset

export class Hold {
  private readonly held = new Map<number, Held>()
  private counts = new Map<number, number>()   // commits of each surface since the last frame
  private readonly fast = new Map<number, number>()   // the slow frames a fast surface may still have
  private timer: ReturnType<typeof setTimeout> | undefined

  private readonly set: (state: SurfaceState, uploaded: () => void) => void
  private readonly refused: (content: Content) => boolean
  constructor (set: (state: SurfaceState, uploaded: () => void) => void, refused: (content: Content) => boolean) {
    this.set = set
    this.refused = refused
  }

  surface (state: SurfaceState, uploaded: () => void): void {
    const id = state.id
    // What cannot be shown is said at once, and takes the place of what was waiting.
    const wrong = state.content !== undefined && this.refused(state.content)
    if (wrong) this.drop(id)
    const old = this.held.get(id)
    const count = this.counts.get(id) ?? 0
    const changed = state.content !== undefined && state.damage.length > 0
    if (changed) this.counts.set(id, count + 1)
    if (old === undefined && (wrong || !changed || (count === 0 && !this.fast.has(id)))) {
      this.apply(state, [uploaded])
      return
    }
    if (old === undefined) {
      this.held.set(id, { state, release: [uploaded] })
      this.timer ??= setTimeout(() => { this.flush() }, LONGEST)
      return
    }
    const was = old.state.content
    if (state.content === undefined) {
      this.held.delete(id)
      for (const release of old.release) release()
      this.apply(state, [uploaded])
      return
    }
    const skipped = was !== undefined && !same(was, state.content)
    if (skipped) {
      // The content that is never read goes back to its program now.
      if (was.kind === 'bitmap') was.bitmap.close()
      for (const release of old.release.splice(0)) release()
    }
    let damage = state.damage
    // A bitmap with no damage is new as a whole, and stays so.
    if (state.content.kind === 'pixels' || (damage.length > 0 && old.state.damage.length > 0)) {
      damage = old.state.damage.slice()
      for (const rect of state.damage) add(damage, rect, RECTS)
    } else damage = []
    old.state = { ...state, damage }
    old.release.push(uploaded)
  }

  /** Reads what is held: before a frame is drawn. With an id, of that surface alone. */
  flush (only?: number): void {
    for (const [id, { state, release }] of this.held) {
      if (only !== undefined && id !== only) continue
      this.held.delete(id)
      this.apply(state, release)
    }
    if (this.held.size > 0) return
    clearTimeout(this.timer)
    this.timer = undefined
  }

  /** The frame is drawn: what each surface did in it says how its next commit is taken. */
  drawn (): void {
    for (const [id, count] of this.counts) {
      const left = count > 1 ? PATIENCE : (this.fast.get(id) ?? 0) - 1
      if (left > 0) this.fast.set(id, left); else this.fast.delete(id)
    }
    this.counts.clear()
  }

  drop (id: number): void {
    const old = this.held.get(id)
    this.counts.delete(id)
    this.fast.delete(id)
    if (old === undefined) return
    this.held.delete(id)
    if (old.state.content?.kind === 'bitmap') old.state.content.bitmap.close()
    for (const release of old.release) release()
  }

  private apply (state: SurfaceState, release: (() => void)[]): void {
    this.set(state, () => { for (const each of release) each() })
  }
}
