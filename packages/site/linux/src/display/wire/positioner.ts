// xdg_positioner: where a popup goes, and how it is kept on the canvas.
import type { Rect } from '../../seams.js'
import { type XdgPositionerRequests, xdgPositionerError } from './gen/shell.js'
import type { Resource } from './object.js'

export interface Rules {
  width: number
  height: number
  anchorRect: Rect
  anchor: number
  gravity: number
  adjustment: number
  offset: { x: number, y: number }
  /** Placed again when the parent moves or changes size, or the canvas does. */
  reactive: boolean
}

export class Positioner {
  readonly rules: Rules = { width: 0, height: 0, anchorRect: { x: 0, y: 0, width: 0, height: 0 }, anchor: 0, gravity: 0, adjustment: 0, offset: { x: 0, y: 0 }, reactive: false }
  private anchored = false

  constructor (resource: Resource) {
    const bad = (what: string): Error => resource.error(xdgPositionerError.invalidInput, what)
    resource.implement<XdgPositionerRequests>({
      destroy: () => {},
      setSize: (width, height) => {
        if (width <= 0 || height <= 0) throw bad('the size is not positive')
        Object.assign(this.rules, { width, height })
      },
      setAnchorRect: (x, y, width, height) => {
        if (width < 0 || height < 0) throw bad('the anchor rectangle has a negative size')
        this.rules.anchorRect = { x, y, width, height }
        this.anchored = true
      },
      setAnchor: anchor => { if (anchor > 8) throw bad('unknown anchor'); this.rules.anchor = anchor },
      setGravity: gravity => { if (gravity > 8) throw bad('unknown gravity'); this.rules.gravity = gravity },
      setConstraintAdjustment: adjustment => { this.rules.adjustment = adjustment },
      setOffset: (x, y) => { this.rules.offset = { x, y } },
      setReactive: () => { this.rules.reactive = true },
      // Of the parent only its place bounds a popup, so the size it is about to have changes nothing.
      setParentSize: () => {},
      setParentConfigure: () => {},
    }, this)
  }

  /** A copy of complete rules, or undefined: the size and the anchor rectangle are needed. */
  complete (): Rules | undefined {
    return this.rules.width > 0 && this.anchored ? structuredClone(this.rules) : undefined
  }
}

/** -1, 0 or 1 along each axis for an anchor or gravity value. */
function sides (edge: number): { x: number, y: number } {
  const x = [3, 5, 6].includes(edge) ? -1 : [4, 7, 8].includes(edge) ? 1 : 0
  const y = [1, 5, 7].includes(edge) ? -1 : [2, 6, 8].includes(edge) ? 1 : 0
  return { x, y }
}

interface Axis { anchorAt: number, anchorSize: number, anchor: number, gravity: number, offset: number, size: number }

const start = (a: Axis): number =>
  a.anchorAt + (a.anchor < 0 ? 0 : a.anchor > 0 ? a.anchorSize : Math.floor(a.anchorSize / 2)) +
  (a.gravity < 0 ? -a.size : a.gravity > 0 ? 0 : -Math.floor(a.size / 2)) + a.offset

/** One axis: flip, then slide, then resize, each only where the rules allow it. */
function solve (a: Axis, low: number, high: number, slide: boolean, flip: boolean, resize: boolean): { at: number, size: number } {
  let at = start(a)
  let size = a.size
  const fits = (p: number): boolean => p >= low && p + size <= high
  if (fits(at)) return { at, size }
  if (flip) {
    // "The adjusted position is calculated given the original anchor rectangle and offset" (xdg_positioner).
    const flipped = start({ ...a, anchor: -a.anchor, gravity: -a.gravity })
    if (fits(flipped)) return { at: flipped, size }
  }
  if (slide) at = size > high - low ? (a.gravity < 0 ? high - size : low) : Math.max(low, Math.min(at, high - size))
  if (resize && !fits(at)) {
    const end = Math.min(high, at + size)
    at = Math.max(low, at)
    size = Math.max(1, end - at)
  }
  return { at, size }
}

/** The popup's rectangle relative to the parent's window geometry. `bounds` is the canvas in the same coordinates. */
export function place (rules: Rules, bounds: Rect): Rect {
  const anchor = sides(rules.anchor), gravity = sides(rules.gravity)
  const x = solve({ anchorAt: rules.anchorRect.x, anchorSize: rules.anchorRect.width, anchor: anchor.x, gravity: gravity.x, offset: rules.offset.x, size: rules.width },
    bounds.x, bounds.x + bounds.width, (rules.adjustment & 1) !== 0, (rules.adjustment & 4) !== 0, (rules.adjustment & 16) !== 0)
  const y = solve({ anchorAt: rules.anchorRect.y, anchorSize: rules.anchorRect.height, anchor: anchor.y, gravity: gravity.y, offset: rules.offset.y, size: rules.height },
    bounds.y, bounds.y + bounds.height, (rules.adjustment & 2) !== 0, (rules.adjustment & 8) !== 0, (rules.adjustment & 32) !== 0)
  return { x: x.at, y: y.at, width: x.size, height: y.size }
}
