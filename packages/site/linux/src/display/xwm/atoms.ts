// The atoms the window manager names, asked once.
import type { Requests } from './x11/requests.js'

/** Predefined by the protocol. */
export const Atom = { primary: 1, atom: 4, cardinal: 6, string: 31, window: 33, wmName: 39, wmHints: 35, wmNormalHints: 40, wmSizeHints: 41, wmClass: 67, wmTransientFor: 68 } as const

const NAMES = [
  'WM_S0', '_NET_WM_CM_S0', 'WM_PROTOCOLS', 'WM_DELETE_WINDOW', 'WM_TAKE_FOCUS', 'WM_STATE', 'WM_CHANGE_STATE', 'UTF8_STRING', 'COMPOUND_TEXT', '_NET_SUPPORTED', '_NET_SUPPORTING_WM_CHECK',
  '_NET_WM_NAME', '_NET_ACTIVE_WINDOW', '_NET_CLIENT_LIST', '_NET_CLIENT_LIST_STACKING', '_NET_CLOSE_WINDOW', '_NET_WM_STATE', '_NET_WM_STATE_FULLSCREEN',
  '_NET_WM_STATE_MAXIMIZED_VERT', '_NET_WM_STATE_MAXIMIZED_HORZ', '_NET_WM_STATE_MODAL', '_NET_WM_STATE_HIDDEN', '_NET_WM_WINDOW_TYPE', '_NET_WM_WINDOW_TYPE_NORMAL',
  '_NET_WM_WINDOW_TYPE_DIALOG', '_NET_WM_WINDOW_TYPE_UTILITY', '_NET_WM_WINDOW_TYPE_SPLASH', '_NET_WM_WINDOW_TYPE_TOOLBAR', '_NET_WM_WINDOW_TYPE_MENU',
  '_NET_WM_WINDOW_TYPE_DROPDOWN_MENU', '_NET_WM_WINDOW_TYPE_POPUP_MENU', '_NET_WM_WINDOW_TYPE_TOOLTIP', '_NET_WM_WINDOW_TYPE_NOTIFICATION',
  '_NET_WM_WINDOW_TYPE_COMBO', '_NET_WM_WINDOW_TYPE_DND', '_NET_FRAME_EXTENTS', '_NET_REQUEST_FRAME_EXTENTS', '_NET_WM_MOVERESIZE', '_NET_WORKAREA',
  '_NET_NUMBER_OF_DESKTOPS', '_NET_CURRENT_DESKTOP', '_NET_DESKTOP_GEOMETRY', '_NET_DESKTOP_VIEWPORT', '_MOTIF_WM_HINTS', 'WL_SURFACE_ID', 'WL_SURFACE_SERIAL',
  'CLIPBOARD', 'TARGETS', 'TIMESTAMP', 'INCR', 'TEXT', 'text/plain;charset=utf-8', 'text/plain', 'ORIVON_SELECTION',
  'XdndAware', 'XdndEnter', 'XdndPosition', 'XdndStatus', 'XdndLeave', 'XdndDrop', 'XdndFinished', 'XdndSelection', 'XdndTypeList', 'XdndActionCopy',
] as const

export type AtomName = typeof NAMES[number]
export type Atoms = Readonly<Record<AtomName, number>>

export async function internAtoms (x: Requests): Promise<Atoms> {
  const ids = await Promise.all(NAMES.map(name => x.atom(name)))
  return Object.fromEntries(NAMES.map((name, i) => [name, ids[i] ?? 0])) as Atoms
}
