// One X window as the window manager knows it, and where it goes.
import type { Rect } from '../../seams.js'
import type { Facts } from './props.js'
import type { SurfaceRef } from './shell.js'
import type { Atoms } from './atoms.js'

/** The renderer's title bar stands this far above a decorated window. */
export const TITLE_HEIGHT = 30

export interface XWindow {
  id: number
  override: boolean
  rect: Rect
  surface: SurfaceRef | undefined
  mapped: boolean
  facts: Facts | undefined
  maximized: boolean
  fullscreen: boolean
  /** Where it was before it filled the canvas. */
  floating: Rect | undefined
  shown: boolean
}

export const newWindow = (id: number, override: boolean, rect: Rect): XWindow =>
  ({ id, override, rect, surface: undefined, mapped: false, facts: undefined, maximized: false, fullscreen: false, floating: undefined, shown: false })

const MENU_TYPES = ['_NET_WM_WINDOW_TYPE_MENU', '_NET_WM_WINDOW_TYPE_DROPDOWN_MENU', '_NET_WM_WINDOW_TYPE_POPUP_MENU', '_NET_WM_WINDOW_TYPE_TOOLTIP',
  '_NET_WM_WINDOW_TYPE_COMBO', '_NET_WM_WINDOW_TYPE_DND', '_NET_WM_WINDOW_TYPE_NOTIFICATION'] as const

/** Menus, tooltips and the like: no frame, no keyboard of their own, placed where the program puts them. */
export const isPopup = (w: XWindow, atoms: Atoms): boolean => w.override || (w.facts?.types.some(t => MENU_TYPES.some(name => atoms[name] === t)) ?? false)

export function isDecorated (w: XWindow, atoms: Atoms): boolean {
  if (isPopup(w, atoms) || w.maximized || w.fullscreen || w.facts?.bare === true) return false
  return !(w.facts?.types.includes(atoms._NET_WM_WINDOW_TYPE_SPLASH) ?? false)
}

/** Whether a window may be the one that fills the canvas: a normal one that can be any size and belongs to none. */
export function mayFill (w: XWindow, atoms: Atoms): boolean {
  const facts = w.facts
  if (facts === undefined || w.override || facts.transientFor !== undefined) return false
  if (facts.max.width > 0 && facts.max.width === facts.min.width && facts.max.height === facts.min.height) return false
  return facts.types.length === 0 || facts.types.includes(atoms._NET_WM_WINDOW_TYPE_NORMAL)
}

/** Where a floating window that was not placed by its program goes: over its parent's middle, else in a cascade. */
export function place (w: XWindow, parent: XWindow | undefined, count: number, canvas: { width: number, height: number }): { x: number, y: number } {
  const { width, height } = w.rect
  const step = 40 + 30 * (count % 8)
  let { x, y } = w.facts?.position === true && (w.rect.x !== 0 || w.rect.y !== 0) ? w.rect : { x: step, y: step }
  if (parent !== undefined) {
    x = parent.rect.x + Math.floor((parent.rect.width - width) / 2)
    y = parent.rect.y + Math.floor((parent.rect.height - height) / 2)
  }
  return { x: Math.max(0, Math.min(x, canvas.width - width)), y: Math.max(TITLE_HEIGHT, Math.min(y, canvas.height - height)) }
}
