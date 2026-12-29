// Draws the changed parts of the canvas, leaving out what is hidden.
import type { Rect } from '../../seams.js'
import { Programs } from './programs.js'
import { contains, empty, intersect, subtract } from './rect.js'
import type { Item } from './scene.js'

export class Painter {
  private readonly gl: WebGL2RenderingContext
  private readonly programs: Programs
  quads = 0
  pixels = 0

  constructor (gl: WebGL2RenderingContext) {
    this.gl = gl
    this.programs = new Programs(gl)
  }

  /** Draws every rectangle of `rects` anew from `items`, over `background`. */
  paint (items: readonly Item[], rects: readonly Rect[], width: number, height: number, background: readonly [number, number, number]): void {
    const { gl } = this
    const screen = { x: 0, y: 0, width, height }
    gl.viewport(0, 0, width, height)
    gl.enable(gl.SCISSOR_TEST)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    for (const wanted of rects) {
      const area = intersect(wanted, screen)
      if (empty(area)) continue
      // The highest item that hides the whole area is the first that has to be drawn.
      let first = items.length - 1
      while (first >= 0 && !hides(items[first] as Item, area)) first--
      if (first < 0) {
        this.scissor(area, height)
        gl.clearColor(background[0], background[1], background[2], 1)
        gl.clear(gl.COLOR_BUFFER_BIT)
        first = 0
      }
      for (let i = first; i < items.length; i++) {
        const item = items[i] as Item
        const part = intersect(item.dest, area)
        if (empty(part) || items.some((above, j) => j > i && hides(above, part))) continue
        this.use(item, width, height)
        // Opaque parts replace what is there, the rest is laid over it: the result does not depend on the area drawn.
        gl.disable(gl.BLEND)
        for (const solid of item.opaque) this.quad(intersect(solid, part), height)
        gl.enable(gl.BLEND)
        for (const rest of subtract(part, item.opaque)) this.quad(rest, height)
      }
    }
    gl.disable(gl.SCISSOR_TEST)
  }

  private use (item: Item, width: number, height: number): void {
    const { gl } = this
    const { dest, paint } = item
    const { handle, uniforms } = paint.kind === 'colour' ? this.programs.colour() : this.programs.texture(paint.order, paint.placement.nearest)
    gl.useProgram(handle)
    gl.uniform2f(uniforms.screen, width, height)
    gl.uniform4f(uniforms.dest, dest.x, dest.y, dest.width, dest.height)
    if (paint.kind === 'colour') {
      gl.uniform3f(uniforms.plain, ...paint.colour as [number, number, number])
      return
    }
    const { map, clamp, nearest } = paint.placement
    gl.uniformMatrix3x2fv(uniforms.map, false, [map.a, map.d, map.b, map.e, map.c, map.f])
    gl.uniform4f(uniforms.bounds, clamp.x, clamp.y, clamp.x + clamp.width, clamp.y + clamp.height)
    gl.bindTexture(gl.TEXTURE_2D, paint.handle)
    const filter = nearest ? gl.NEAREST : gl.LINEAR
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
  }

  private scissor (rect: Rect, height: number): void {
    this.gl.scissor(rect.x, height - rect.y - rect.height, rect.width, rect.height)
  }

  private quad (rect: Rect, height: number): void {
    if (empty(rect)) return
    this.scissor(rect, height)
    this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4)
    this.quads++
    this.pixels += rect.width * rect.height
  }
}

const hides = (item: Item, area: Rect): boolean => item.opaque.some((solid) => contains(solid, area))
