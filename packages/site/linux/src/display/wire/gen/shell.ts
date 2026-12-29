// Written by scripts/protocols.mjs from the protocol XML of wayland and wayland-protocols (MIT). Do not edit.
import type { Interface, Resource } from '../object.js'

export const xdgWmBase: Interface = {
  name: 'xdg_wm_base', version: 7,
  requests: [
    ['destroy', '', [], 1, true],
    ['create_positioner', 'n', ['xdg_positioner'], 1, false],
    ['get_xdg_surface', 'no', ['xdg_surface', 'wl_surface'], 1, false],
    ['pong', 'u', [], 1, false]
  ],
  events: [
    ['ping', 'u', [], 1, false]
  ],
}
export interface XdgWmBaseRequests {
  destroy: () => void
  createPositioner: (id: Resource) => void
  getXdgSurface: (id: Resource, surface: Resource) => void
  pong: (serial: number) => void
}
export const xdgWmBaseSend = {
  ping: (to: Resource, serial: number): void => { to.send(0, serial) },
}
export const xdgWmBaseError = { role: 0, defunctSurfaces: 1, notTheTopmostPopup: 2, invalidPopupParent: 3, invalidSurfaceState: 4, invalidPositioner: 5, unresponsive: 6 } as const

export const xdgPositioner: Interface = {
  name: 'xdg_positioner', version: 7,
  requests: [
    ['destroy', '', [], 1, true],
    ['set_size', 'ii', [], 1, false],
    ['set_anchor_rect', 'iiii', [], 1, false],
    ['set_anchor', 'u', [], 1, false],
    ['set_gravity', 'u', [], 1, false],
    ['set_constraint_adjustment', 'u', [], 1, false],
    ['set_offset', 'ii', [], 1, false],
    ['set_reactive', '', [], 3, false],
    ['set_parent_size', 'ii', [], 3, false],
    ['set_parent_configure', 'u', [], 3, false]
  ],
  events: [

  ],
}
export interface XdgPositionerRequests {
  destroy: () => void
  setSize: (width: number, height: number) => void
  setAnchorRect: (x: number, y: number, width: number, height: number) => void
  setAnchor: (anchor: number) => void
  setGravity: (gravity: number) => void
  setConstraintAdjustment: (constraintAdjustment: number) => void
  setOffset: (x: number, y: number) => void
  setReactive: () => void
  setParentSize: (parentWidth: number, parentHeight: number) => void
  setParentConfigure: (serial: number) => void
}
export const xdgPositionerError = { invalidInput: 0 } as const
export const xdgPositionerAnchor = { none: 0, top: 1, bottom: 2, left: 3, right: 4, topLeft: 5, bottomLeft: 6, topRight: 7, bottomRight: 8 } as const
export const xdgPositionerGravity = { none: 0, top: 1, bottom: 2, left: 3, right: 4, topLeft: 5, bottomLeft: 6, topRight: 7, bottomRight: 8 } as const
export const xdgPositionerConstraintAdjustment = { none: 0, slideX: 1, slideY: 2, flipX: 4, flipY: 8, resizeX: 16, resizeY: 32 } as const

export const xdgSurface: Interface = {
  name: 'xdg_surface', version: 7,
  requests: [
    ['destroy', '', [], 1, true],
    ['get_toplevel', 'n', ['xdg_toplevel'], 1, false],
    ['get_popup', 'n?oo', ['xdg_popup', 'xdg_surface', 'xdg_positioner'], 1, false],
    ['set_window_geometry', 'iiii', [], 1, false],
    ['ack_configure', 'u', [], 1, false]
  ],
  events: [
    ['configure', 'u', [], 1, false]
  ],
}
export interface XdgSurfaceRequests {
  destroy: () => void
  getToplevel: (id: Resource) => void
  getPopup: (id: Resource, parent: Resource | null, positioner: Resource) => void
  setWindowGeometry: (x: number, y: number, width: number, height: number) => void
  ackConfigure: (serial: number) => void
}
export const xdgSurfaceSend = {
  configure: (to: Resource, serial: number): void => { to.send(0, serial) },
}
export const xdgSurfaceError = { notConstructed: 1, alreadyConstructed: 2, unconfiguredBuffer: 3, invalidSerial: 4, invalidSize: 5, defunctRoleObject: 6 } as const

export const xdgToplevel: Interface = {
  name: 'xdg_toplevel', version: 7,
  requests: [
    ['destroy', '', [], 1, true],
    ['set_parent', '?o', ['xdg_toplevel'], 1, false],
    ['set_title', 's', [], 1, false],
    ['set_app_id', 's', [], 1, false],
    ['show_window_menu', 'ouii', ['wl_seat'], 1, false],
    ['move', 'ou', ['wl_seat'], 1, false],
    ['resize', 'ouu', ['wl_seat'], 1, false],
    ['set_max_size', 'ii', [], 1, false],
    ['set_min_size', 'ii', [], 1, false],
    ['set_maximized', '', [], 1, false],
    ['unset_maximized', '', [], 1, false],
    ['set_fullscreen', '?o', ['wl_output'], 1, false],
    ['unset_fullscreen', '', [], 1, false],
    ['set_minimized', '', [], 1, false]
  ],
  events: [
    ['configure', 'iia', [], 1, false],
    ['close', '', [], 1, false],
    ['configure_bounds', 'ii', [], 4, false],
    ['wm_capabilities', 'a', [], 5, false]
  ],
}
export interface XdgToplevelRequests {
  destroy: () => void
  setParent: (parent: Resource | null) => void
  setTitle: (title: string) => void
  setAppId: (appId: string) => void
  showWindowMenu: (seat: Resource, serial: number, x: number, y: number) => void
  move: (seat: Resource, serial: number) => void
  resize: (seat: Resource, serial: number, edges: number) => void
  setMaxSize: (width: number, height: number) => void
  setMinSize: (width: number, height: number) => void
  setMaximized: () => void
  unsetMaximized: () => void
  setFullscreen: (output: Resource | null) => void
  unsetFullscreen: () => void
  setMinimized: () => void
}
export const xdgToplevelSend = {
  configure: (to: Resource, width: number, height: number, states: Uint8Array): void => { to.send(0, width, height, states) },
  close: (to: Resource): void => { to.send(1) },
  configureBounds: (to: Resource, width: number, height: number): void => { to.send(2, width, height) },
  wmCapabilities: (to: Resource, capabilities: Uint8Array): void => { to.send(3, capabilities) },
}
export const xdgToplevelError = { invalidResizeEdge: 0, invalidParent: 1, invalidSize: 2 } as const
export const xdgToplevelResizeEdge = { none: 0, top: 1, bottom: 2, left: 4, topLeft: 5, bottomLeft: 6, right: 8, topRight: 9, bottomRight: 10 } as const
export const xdgToplevelState = { maximized: 1, fullscreen: 2, resizing: 3, activated: 4, tiledLeft: 5, tiledRight: 6, tiledTop: 7, tiledBottom: 8, suspended: 9, constrainedLeft: 10, constrainedRight: 11, constrainedTop: 12, constrainedBottom: 13 } as const
export const xdgToplevelWmCapabilities = { windowMenu: 1, maximize: 2, fullscreen: 3, minimize: 4 } as const

export const xdgPopup: Interface = {
  name: 'xdg_popup', version: 7,
  requests: [
    ['destroy', '', [], 1, true],
    ['grab', 'ou', ['wl_seat'], 1, false],
    ['reposition', 'ou', ['xdg_positioner'], 3, false]
  ],
  events: [
    ['configure', 'iiii', [], 1, false],
    ['popup_done', '', [], 1, false],
    ['repositioned', 'u', [], 3, false]
  ],
}
export interface XdgPopupRequests {
  destroy: () => void
  grab: (seat: Resource, serial: number) => void
  reposition: (positioner: Resource, token: number) => void
}
export const xdgPopupSend = {
  configure: (to: Resource, x: number, y: number, width: number, height: number): void => { to.send(0, x, y, width, height) },
  popupDone: (to: Resource): void => { to.send(1) },
  repositioned: (to: Resource, token: number): void => { to.send(2, token) },
}
export const xdgPopupError = { invalidGrab: 0 } as const

export const zxdgDecorationManagerV1: Interface = {
  name: 'zxdg_decoration_manager_v1', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['get_toplevel_decoration', 'no', ['zxdg_toplevel_decoration_v1', 'xdg_toplevel'], 1, false]
  ],
  events: [

  ],
}
export interface ZxdgDecorationManagerV1Requests {
  destroy: () => void
  getToplevelDecoration: (id: Resource, toplevel: Resource) => void
}

export const zxdgToplevelDecorationV1: Interface = {
  name: 'zxdg_toplevel_decoration_v1', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['set_mode', 'u', [], 1, false],
    ['unset_mode', '', [], 1, false]
  ],
  events: [
    ['configure', 'u', [], 1, false]
  ],
}
export interface ZxdgToplevelDecorationV1Requests {
  destroy: () => void
  setMode: (mode: number) => void
  unsetMode: () => void
}
export const zxdgToplevelDecorationV1Send = {
  configure: (to: Resource, mode: number): void => { to.send(0, mode) },
}
export const zxdgToplevelDecorationV1Error = { unconfiguredBuffer: 0, alreadyConstructed: 1, orphaned: 2, invalidMode: 3 } as const
export const zxdgToplevelDecorationV1Mode = { clientSide: 1, serverSide: 2 } as const

export const zxdgOutputManagerV1: Interface = {
  name: 'zxdg_output_manager_v1', version: 3,
  requests: [
    ['destroy', '', [], 1, true],
    ['get_xdg_output', 'no', ['zxdg_output_v1', 'wl_output'], 1, false]
  ],
  events: [

  ],
}
export interface ZxdgOutputManagerV1Requests {
  destroy: () => void
  getXdgOutput: (id: Resource, output: Resource) => void
}

export const zxdgOutputV1: Interface = {
  name: 'zxdg_output_v1', version: 3,
  requests: [
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['logical_position', 'ii', [], 1, false],
    ['logical_size', 'ii', [], 1, false],
    ['done', '', [], 1, false],
    ['name', 's', [], 2, false],
    ['description', 's', [], 2, false]
  ],
}
export interface ZxdgOutputV1Requests {
  destroy: () => void
}
export const zxdgOutputV1Send = {
  logicalPosition: (to: Resource, x: number, y: number): void => { to.send(0, x, y) },
  logicalSize: (to: Resource, width: number, height: number): void => { to.send(1, width, height) },
  done: (to: Resource): void => { to.send(2) },
  name: (to: Resource, name: string): void => { to.send(3, name) },
  description: (to: Resource, description: string): void => { to.send(4, description) },
}

export const zxdgExporterV2: Interface = {
  name: 'zxdg_exporter_v2', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['export_toplevel', 'no', ['zxdg_exported_v2', 'wl_surface'], 1, false]
  ],
  events: [

  ],
}
export interface ZxdgExporterV2Requests {
  destroy: () => void
  exportToplevel: (id: Resource, surface: Resource) => void
}
export const zxdgExporterV2Error = { invalidSurface: 0 } as const

export const zxdgImporterV2: Interface = {
  name: 'zxdg_importer_v2', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['import_toplevel', 'ns', ['zxdg_imported_v2'], 1, false]
  ],
  events: [

  ],
}
export interface ZxdgImporterV2Requests {
  destroy: () => void
  importToplevel: (id: Resource, handle: string) => void
}

export const zxdgExportedV2: Interface = {
  name: 'zxdg_exported_v2', version: 1,
  requests: [
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['handle', 's', [], 1, false]
  ],
}
export interface ZxdgExportedV2Requests {
  destroy: () => void
}
export const zxdgExportedV2Send = {
  handle: (to: Resource, handle: string): void => { to.send(0, handle) },
}

export const zxdgImportedV2: Interface = {
  name: 'zxdg_imported_v2', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['set_parent_of', 'o', ['wl_surface'], 1, false]
  ],
  events: [
    ['destroyed', '', [], 1, false]
  ],
}
export interface ZxdgImportedV2Requests {
  destroy: () => void
  setParentOf: (surface: Resource) => void
}
export const zxdgImportedV2Send = {
  destroyed: (to: Resource): void => { to.send(0) },
}
export const zxdgImportedV2Error = { invalidSurface: 0 } as const

export const xdgActivationV1: Interface = {
  name: 'xdg_activation_v1', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['get_activation_token', 'n', ['xdg_activation_token_v1'], 1, false],
    ['activate', 'so', ['wl_surface'], 1, false]
  ],
  events: [

  ],
}
export interface XdgActivationV1Requests {
  destroy: () => void
  getActivationToken: (id: Resource) => void
  activate: (token: string, surface: Resource) => void
}

export const xdgActivationTokenV1: Interface = {
  name: 'xdg_activation_token_v1', version: 1,
  requests: [
    ['set_serial', 'uo', ['wl_seat'], 1, false],
    ['set_app_id', 's', [], 1, false],
    ['set_surface', 'o', ['wl_surface'], 1, false],
    ['commit', '', [], 1, false],
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['done', 's', [], 1, false]
  ],
}
export interface XdgActivationTokenV1Requests {
  setSerial: (serial: number, seat: Resource) => void
  setAppId: (appId: string) => void
  setSurface: (surface: Resource) => void
  commit: () => void
  destroy: () => void
}
export const xdgActivationTokenV1Send = {
  done: (to: Resource, token: string): void => { to.send(0, token) },
}
export const xdgActivationTokenV1Error = { alreadyUsed: 0 } as const

export const xwaylandShellV1: Interface = {
  name: 'xwayland_shell_v1', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['get_xwayland_surface', 'no', ['xwayland_surface_v1', 'wl_surface'], 1, false]
  ],
  events: [

  ],
}
export interface XwaylandShellV1Requests {
  destroy: () => void
  getXwaylandSurface: (id: Resource, surface: Resource) => void
}
export const xwaylandShellV1Error = { role: 0 } as const

export const xwaylandSurfaceV1: Interface = {
  name: 'xwayland_surface_v1', version: 1,
  requests: [
    ['set_serial', 'uu', [], 1, false],
    ['destroy', '', [], 1, true]
  ],
  events: [

  ],
}
export interface XwaylandSurfaceV1Requests {
  setSerial: (serialLo: number, serialHi: number) => void
  destroy: () => void
}
export const xwaylandSurfaceV1Error = { alreadyAssociated: 0, invalidSerial: 1 } as const

export const orgKdeKwinServerDecorationManager: Interface = {
  name: 'org_kde_kwin_server_decoration_manager', version: 1,
  requests: [
    ['create', 'no', ['org_kde_kwin_server_decoration', 'wl_surface'], 1, false]
  ],
  events: [
    ['default_mode', 'u', [], 1, false]
  ],
}
export interface OrgKdeKwinServerDecorationManagerRequests {
  create: (id: Resource, surface: Resource) => void
}
export const orgKdeKwinServerDecorationManagerSend = {
  defaultMode: (to: Resource, mode: number): void => { to.send(0, mode) },
}

export const orgKdeKwinServerDecoration: Interface = {
  name: 'org_kde_kwin_server_decoration', version: 1,
  requests: [
    ['release', '', [], 1, true],
    ['request_mode', 'u', [], 1, false]
  ],
  events: [
    ['mode', 'u', [], 1, false]
  ],
}
export interface OrgKdeKwinServerDecorationRequests {
  release: () => void
  requestMode: (mode: number) => void
}
export const orgKdeKwinServerDecorationSend = {
  mode: (to: Resource, mode: number): void => { to.send(0, mode) },
}
