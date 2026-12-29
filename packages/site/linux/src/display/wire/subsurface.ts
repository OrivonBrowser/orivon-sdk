// wl_subcompositor and wl_subsurface: children placed on a parent, synchronized or not.
import { type WlSubcompositorRequests, type WlSubsurfaceRequests, wlSubcompositorError, wlSubsurfaceError } from './gen/core.js'
import { type Resource, dataOf } from './object.js'
import { type Pending, Surface } from './surface.js'

export class Subsurface {
  position = { x: 0, y: 0 }
  pendingPosition = { x: 0, y: 0 }
  sync = true
  /** Whether the parent's last state listed this child. */
  shown = false
  cached: Pending | undefined
  private gone = false

  readonly surface: Surface
  parent: Surface
  constructor (surface: Surface, parent: Surface) {
    this.surface = surface
    this.parent = parent
  }

  /** A child of a synchronized child behaves synchronized whatever its own mode. */
  synchronized (): boolean { return !this.gone && (this.sync || this.parent.sub?.synchronized() === true) }

  orphan (): void {
    if (this.gone) return
    this.gone = true
    const parent = this.parent
    for (const stack of [parent, parent.restacked]) {
      if (stack === undefined) continue
      stack.below = stack.below.filter(s => s !== this)
      stack.above = stack.above.filter(s => s !== this)
    }
    this.surface.sub = undefined
    this.surface.role = undefined
    if (this.cached?.held === true) this.cached.buffer?.unused()
    this.cached = undefined
    parent.publish([])
  }

  /** Places this child just above or below `other`, a sibling or the parent. */
  private place (resource: Resource, other: Surface, above: boolean): void {
    const parent = this.parent
    const sibling = other.sub
    if (other !== parent && (sibling === undefined || sibling.parent !== parent || sibling === this)) {
      throw resource.error(wlSubsurfaceError.badSurface, 'not a sibling or the parent')
    }
    // The order is the parent's state: it shows when that is applied.
    const stack = parent.restacked ??= { below: [...parent.below], above: [...parent.above] }
    stack.below = stack.below.filter(s => s !== this)
    stack.above = stack.above.filter(s => s !== this)
    if (other === parent) {
      if (above) stack.above.unshift(this)
      else stack.below.push(this)
      return
    }
    const list = stack.below.includes(sibling as Subsurface) ? stack.below : stack.above
    list.splice(list.indexOf(sibling as Subsurface) + (above ? 1 : 0), 0, this)
  }

  implement (resource: Resource): void {
    resource.implement<WlSubsurfaceRequests>({
      destroy: () => {},
      setPosition: (x, y) => { this.pendingPosition = { x, y } },
      placeAbove: sibling => { this.place(resource, dataOf(sibling, Surface), true) },
      placeBelow: sibling => { this.place(resource, dataOf(sibling, Surface), false) },
      setSync: () => { this.sync = true },
      setDesync: () => {
        this.sync = false
        const cached = this.cached
        if (cached !== undefined && !this.synchronized()) {
          this.cached = undefined
          this.surface.apply(cached)
        }
      },
    }, this)
    resource.onDestroy(() => { this.orphan() })
  }
}

const MAX_DEPTH = 32
const MAX_CHILDREN = 256

/** Surfaces from this one down to its deepest child, itself among them. */
const height = (surface: Surface): number => 1 + Math.max(0, ...[...surface.below, ...surface.above].map(s => height(s.surface)))

export function subcompositor (resource: Resource): void {
  resource.implement<WlSubcompositorRequests>({
    destroy: () => {},
    getSubsurface: (id, child, over) => {
      const surface = dataOf(child, Surface)
      const parent = dataOf(over, Surface)
      let depth = height(surface)
      for (let p: Surface | undefined = parent; p !== undefined; p = p.sub?.parent) {
        if (p === surface) throw resource.error(wlSubcompositorError.badParent, 'a surface cannot be its own ancestor')
        depth++
      }
      // The tree is walked by recursion, and its children at every commit.
      if (depth > MAX_DEPTH) throw resource.error(wlSubcompositorError.badSurface, `subsurfaces nest deeper than ${MAX_DEPTH}`)
      if (parent.below.length + parent.above.length >= MAX_CHILDREN) throw resource.error(wlSubcompositorError.badSurface, 'too many subsurfaces on one surface')
      const sub = new Subsurface(surface, parent)
      surface.setRole('subsurface', {
        name: 'subsurface',
        committed: () => { surface.server.childCommitted(surface) },
      }, () => resource.error(wlSubcompositorError.badSurface, 'the surface has a role'))
      surface.sub = sub
      parent.above.push(sub)
      parent.restacked?.above.push(sub)
      sub.implement(id)
    },
  })
}
