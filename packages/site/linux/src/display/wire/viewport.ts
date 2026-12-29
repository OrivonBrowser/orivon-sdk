// wp_viewporter: a source rectangle and a destination size for a surface.
import { type WpViewportRequests, type WpViewporterRequests, wpViewportError, wpViewporterError } from './gen/surface.js'
import { type Resource, dataOf } from './object.js'
import { Surface } from './surface.js'

/** Refuses what only the two states together can show to be wrong. */
export function checkViewport (surface: Surface): void {
  const { viewport, source, destination, buffer } = surface
  if (viewport === undefined || source === null || buffer === null) return
  if (destination === null && (!Number.isInteger(source.width) || !Number.isInteger(source.height))) {
    throw viewport.error(wpViewportError.badSize, 'the source size is not whole and there is no destination')
  }
  const side = (surface.transform & 1) === 1
  const width = (side ? buffer.height : buffer.width) / surface.scale, height = (side ? buffer.width : buffer.height) / surface.scale
  if (source.x + source.width > width || source.y + source.height > height) throw viewport.error(wpViewportError.outOfBuffer, 'the source reaches outside the buffer')
}

function viewport (resource: Resource, surface: Surface): void {
  let live = true
  surface.viewport = resource
  surface.onDestroy(() => { live = false })
  const check = (): void => { if (!live) throw resource.error(wpViewportError.noSurface, 'the surface is gone') }
  resource.implement<WpViewportRequests>({
    destroy: () => {},
    setSource: (x, y, width, height) => {
      check()
      const unset = x === -1 && y === -1 && width === -1 && height === -1
      if (!unset && (x < 0 || y < 0 || width <= 0 || height <= 0)) throw resource.error(wpViewportError.badValue, 'a bad source rectangle')
      surface.pending.source = unset ? null : { x, y, width, height }
    },
    setDestination: (width, height) => {
      check()
      const unset = width === -1 && height === -1
      if (!unset && (width <= 0 || height <= 0)) throw resource.error(wpViewportError.badValue, 'a bad destination size')
      surface.pending.destination = unset ? null : { width, height }
    },
  })
  resource.onDestroy(() => {
    if (!live) return
    surface.viewport = undefined
    surface.pending.source = null
    surface.pending.destination = null
  })
}

export function viewporter (resource: Resource): void {
  resource.implement<WpViewporterRequests>({
    destroy: () => {},
    getViewport: (id, target) => {
      const surface = dataOf(target, Surface)
      if (surface.viewport !== undefined) throw resource.error(wpViewporterError.viewportExists, 'the surface has a viewport')
      viewport(id, surface)
    },
  })
}
