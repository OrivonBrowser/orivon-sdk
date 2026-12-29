// What the window manager writes of the extended window manager hints: what it supports, the one desktop there is, and
// each window's states and frame.
import { Atom, type Atoms } from './atoms.js'
import { TITLE_HEIGHT, isDecorated, type XWindow } from './window.js'
import type { Requests } from './x11/requests.js'

/** `_NET_SUPPORTED` names exactly what works: a program reads it to decide what to ask for. */
export function supported (atoms: Atoms): number[] {
  return [
    atoms._NET_SUPPORTED, atoms._NET_SUPPORTING_WM_CHECK, atoms._NET_WM_NAME, atoms._NET_ACTIVE_WINDOW, atoms._NET_CLIENT_LIST, atoms._NET_CLIENT_LIST_STACKING,
    atoms._NET_CLOSE_WINDOW, atoms._NET_WM_STATE, atoms._NET_WM_STATE_FULLSCREEN, atoms._NET_WM_STATE_MAXIMIZED_VERT, atoms._NET_WM_STATE_MAXIMIZED_HORZ,
    atoms._NET_WM_STATE_MODAL, atoms._NET_WM_STATE_HIDDEN, atoms._NET_WM_WINDOW_TYPE, atoms._NET_WM_WINDOW_TYPE_NORMAL, atoms._NET_WM_WINDOW_TYPE_DIALOG,
    atoms._NET_WM_WINDOW_TYPE_SPLASH, atoms._NET_WM_WINDOW_TYPE_MENU, atoms._NET_WM_WINDOW_TYPE_DROPDOWN_MENU, atoms._NET_WM_WINDOW_TYPE_POPUP_MENU,
    atoms._NET_WM_WINDOW_TYPE_TOOLTIP, atoms._NET_WM_WINDOW_TYPE_COMBO, atoms._NET_WM_WINDOW_TYPE_DND, atoms._NET_WM_WINDOW_TYPE_NOTIFICATION,
    atoms._NET_FRAME_EXTENTS, atoms._NET_REQUEST_FRAME_EXTENTS, atoms._NET_WM_MOVERESIZE, atoms._NET_WORKAREA, atoms._NET_NUMBER_OF_DESKTOPS,
    atoms._NET_CURRENT_DESKTOP, atoms._NET_DESKTOP_GEOMETRY, atoms._NET_DESKTOP_VIEWPORT,
  ]
}

export function writeDesktop (x: Requests, atoms: Atoms, root: number, { width, height }: { width: number, height: number }): void {
  x.changeProperty(root, atoms._NET_NUMBER_OF_DESKTOPS, Atom.cardinal, 32, [1])
  x.changeProperty(root, atoms._NET_CURRENT_DESKTOP, Atom.cardinal, 32, [0])
  x.changeProperty(root, atoms._NET_DESKTOP_GEOMETRY, Atom.cardinal, 32, [width, height])
  x.changeProperty(root, atoms._NET_DESKTOP_VIEWPORT, Atom.cardinal, 32, [0, 0])
  x.changeProperty(root, atoms._NET_WORKAREA, Atom.cardinal, 32, [0, 0, width, height])
}

/** `_NET_WM_STATE` and `_NET_FRAME_EXTENTS`, with the states the manager itself keeps. */
export function writeStates (x: Requests, atoms: Atoms, w: XWindow): void {
  const kept = [atoms._NET_WM_STATE_FULLSCREEN, atoms._NET_WM_STATE_MAXIMIZED_HORZ, atoms._NET_WM_STATE_MAXIMIZED_VERT, atoms._NET_WM_STATE_HIDDEN]
  const states = (w.facts?.states ?? []).filter(a => !kept.includes(a))
  if (w.fullscreen) states.push(atoms._NET_WM_STATE_FULLSCREEN)
  if (w.maximized) states.push(atoms._NET_WM_STATE_MAXIMIZED_HORZ, atoms._NET_WM_STATE_MAXIMIZED_VERT)
  if (w.iconic) states.push(atoms._NET_WM_STATE_HIDDEN)
  if (w.facts !== undefined) w.facts.states = states
  x.changeProperty(w.id, atoms._NET_WM_STATE, Atom.atom, 32, states)
  x.changeProperty(w.id, atoms._NET_FRAME_EXTENTS, Atom.cardinal, 32, [0, 0, isDecorated(w, atoms) ? TITLE_HEIGHT : 0, 0])
}

/** `_NET_WM_MOVERESIZE`'s directions as xdg_toplevel's edge bits, 0 to move; undefined for the keyboard's and cancel. */
export const moveResizeEdges = (direction: number): number | undefined => direction === 8 ? 0 : [5, 1, 9, 8, 10, 2, 6, 4][direction]
