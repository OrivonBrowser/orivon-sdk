// What the window manager needs of the display around it, and what the display asks of it. The Wayland server binds an X
// window to a surface by what Xwayland said on that connection: a serial (xwayland_shell) or an object id.
import type { ClipboardLink, Rect } from '../../seams.js'

export type SurfaceRef = { serial: bigint } | { objectId: number }

export interface XWindowState {
  /** The X id. */
  id: number
  surface: SurfaceRef
  role: 'toplevel' | 'popup'
  /** X id of what it belongs to. */
  parent: number | undefined
  /** The window's own rectangle on the canvas; X and canvas coordinates are the same. */
  rect: Rect
  title: string
  appId: string
  /** The display draws a title bar above `rect`. */
  decorated: boolean
  maximized: boolean
  fullscreen: boolean
}

export interface XwmShell {
  canvas: () => { width: number, height: number }
  /** A window that is none of this X server's fills the canvas: one of these floats over it. */
  covered?: () => boolean
  /** The window is there, or one of its facts changed. */
  show: (window: XWindowState) => void
  hide: (id: number) => void
  /** Its program put it away: it is not drawn, and the person can bring it back (`XwmControls.restore`). */
  iconify: (id: number, title: string, appId: string) => void
  /** A window that is put away has a new title. */
  retitle: (id: number, title: string, appId: string) => void
  /** Put it on top and give it the keyboard. */
  activate: (id: number) => void
  /** Put it on top; the keyboard stays where it is. */
  raise: (id: number) => void
  fullscreen: (on: boolean) => void
  /** The program asked to be dragged or resized with the pointer: xdg_toplevel's edge bits, 0 to move. */
  grab: (id: number, edges: number) => void
  report: (text: string) => void
  clipboard: ClipboardLink | undefined
}

/** What the display tells the window manager. */
export interface XwmControls {
  /** The person's keyboard went to this window, or to none. */
  focus: (id: number | undefined) => void
  /** The close button of its title bar. */
  close: (id: number) => void
  /** The person brought back a window its program had put away. */
  restore: (id: number) => void
  drop?: (id: number, offers: ReadonlyMap<string, string>, at: { x: number, y: number }) => void
  move: (id: number, x: number, y: number) => void
  resize: (id: number, width: number, height: number) => void
  maximize: (id: number, on: boolean) => void
  fullscreen: (id: number, on: boolean) => void
  canvasResized: () => void
  /** `ClipboardLink.outside` is new: the programs of this X server see it. */
  outsideChanged: () => void
}
