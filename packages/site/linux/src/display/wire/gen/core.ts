// Written by scripts/protocols.mjs from the protocol XML of wayland and wayland-protocols (MIT). Do not edit.
import type { Interface, Resource } from '../object.js'
import type { PassedFile, SentFile } from '../../../seams.js'

export const wlDisplay: Interface = {
  name: 'wl_display', version: 1,
  requests: [
    ['sync', 'n', ['wl_callback'], 1, false],
    ['get_registry', 'n', ['wl_registry'], 1, false]
  ],
  events: [
    ['error', 'ous', [''], 1, false],
    ['delete_id', 'u', [], 1, false]
  ],
}
export interface WlDisplayRequests {
  sync: (callback: Resource) => void
  getRegistry: (registry: Resource) => void
}
export const wlDisplaySend = {
  error: (to: Resource, objectId: Resource, code: number, message: string): void => { to.send(0, objectId, code, message) },
  deleteId: (to: Resource, id: number): void => { to.send(1, id) },
}
export const wlDisplayError = { invalidObject: 0, invalidMethod: 1, noMemory: 2, implementation: 3 } as const

export const wlRegistry: Interface = {
  name: 'wl_registry', version: 1,
  requests: [
    ['bind', 'usuu', [], 1, false]
  ],
  events: [
    ['global', 'usu', [], 1, false],
    ['global_remove', 'u', [], 1, false]
  ],
}
export interface WlRegistryRequests {
  bind: (name: number, idInterface: string, idVersion: number, id: number) => void
}
export const wlRegistrySend = {
  global: (to: Resource, name: number, interface_: string, version_: number): void => { to.send(0, name, interface_, version_) },
  globalRemove: (to: Resource, name: number): void => { to.send(1, name) },
}

export const wlCallback: Interface = {
  name: 'wl_callback', version: 1,
  requests: [

  ],
  events: [
    ['done', 'u', [], 1, true]
  ],
}
export interface WlCallbackRequests {
}
export const wlCallbackSend = {
  done: (to: Resource, callbackData: number): void => { to.send(0, callbackData) },
}

export const wlCompositor: Interface = {
  name: 'wl_compositor', version: 6,
  requests: [
    ['create_surface', 'n', ['wl_surface'], 1, false],
    ['create_region', 'n', ['wl_region'], 1, false]
  ],
  events: [

  ],
}
export interface WlCompositorRequests {
  createSurface: (id: Resource) => void
  createRegion: (id: Resource) => void
}

export const wlShmPool: Interface = {
  name: 'wl_shm_pool', version: 2,
  requests: [
    ['create_buffer', 'niiiiu', ['wl_buffer'], 1, false],
    ['destroy', '', [], 1, true],
    ['resize', 'i', [], 1, false]
  ],
  events: [

  ],
}
export interface WlShmPoolRequests {
  createBuffer: (id: Resource, offset: number, width: number, height: number, stride: number, format: number) => void
  destroy: () => void
  resize: (size: number) => void
}

export const wlShm: Interface = {
  name: 'wl_shm', version: 2,
  requests: [
    ['create_pool', 'nhi', ['wl_shm_pool'], 1, false],
    ['release', '', [], 2, true]
  ],
  events: [
    ['format', 'u', [], 1, false]
  ],
}
export interface WlShmRequests {
  createPool: (id: Resource, fd: PassedFile, size: number) => void
  release: () => void
}
export const wlShmSend = {
  format: (to: Resource, format: number): void => { to.send(0, format) },
}
export const wlShmError = { invalidFormat: 0, invalidStride: 1, invalidFd: 2 } as const
export const wlShmFormat = { argb8888: 0, xrgb8888: 1, c8: 0x20203843, rgb332: 0x38424752, bgr233: 0x38524742, xrgb4444: 0x32315258, xbgr4444: 0x32314258, rgbx4444: 0x32315852, bgrx4444: 0x32315842, argb4444: 0x32315241, abgr4444: 0x32314241, rgba4444: 0x32314152, bgra4444: 0x32314142, xrgb1555: 0x35315258, xbgr1555: 0x35314258, rgbx5551: 0x35315852, bgrx5551: 0x35315842, argb1555: 0x35315241, abgr1555: 0x35314241, rgba5551: 0x35314152, bgra5551: 0x35314142, rgb565: 0x36314752, bgr565: 0x36314742, rgb888: 0x34324752, bgr888: 0x34324742, xbgr8888: 0x34324258, rgbx8888: 0x34325852, bgrx8888: 0x34325842, abgr8888: 0x34324241, rgba8888: 0x34324152, bgra8888: 0x34324142, xrgb2101010: 0x30335258, xbgr2101010: 0x30334258, rgbx1010102: 0x30335852, bgrx1010102: 0x30335842, argb2101010: 0x30335241, abgr2101010: 0x30334241, rgba1010102: 0x30334152, bgra1010102: 0x30334142, yuyv: 0x56595559, yvyu: 0x55595659, uyvy: 0x59565955, vyuy: 0x59555956, ayuv: 0x56555941, nv12: 0x3231564e, nv21: 0x3132564e, nv16: 0x3631564e, nv61: 0x3136564e, yuv410: 0x39565559, yvu410: 0x39555659, yuv411: 0x31315559, yvu411: 0x31315659, yuv420: 0x32315559, yvu420: 0x32315659, yuv422: 0x36315559, yvu422: 0x36315659, yuv444: 0x34325559, yvu444: 0x34325659, r8: 0x20203852, r16: 0x20363152, rg88: 0x38384752, gr88: 0x38385247, rg1616: 0x32334752, gr1616: 0x32335247, xrgb16161616f: 0x48345258, xbgr16161616f: 0x48344258, argb16161616f: 0x48345241, abgr16161616f: 0x48344241, xyuv8888: 0x56555958, vuy888: 0x34325556, vuy101010: 0x30335556, y210: 0x30313259, y212: 0x32313259, y216: 0x36313259, y410: 0x30313459, y412: 0x32313459, y416: 0x36313459, xvyu2101010: 0x30335658, xvyu1216161616: 0x36335658, xvyu16161616: 0x38345658, y0l0: 0x304c3059, x0l0: 0x304c3058, y0l2: 0x324c3059, x0l2: 0x324c3058, yuv4208bit: 0x38305559, yuv42010bit: 0x30315559, xrgb8888A8: 0x38415258, xbgr8888A8: 0x38414258, rgbx8888A8: 0x38415852, bgrx8888A8: 0x38415842, rgb888A8: 0x38413852, bgr888A8: 0x38413842, rgb565A8: 0x38413552, bgr565A8: 0x38413542, nv24: 0x3432564e, nv42: 0x3234564e, p210: 0x30313250, p010: 0x30313050, p012: 0x32313050, p016: 0x36313050, axbxgxrx106106106106: 0x30314241, nv15: 0x3531564e, q410: 0x30313451, q401: 0x31303451, xrgb16161616: 0x38345258, xbgr16161616: 0x38344258, argb16161616: 0x38345241, abgr16161616: 0x38344241, c1: 0x20203143, c2: 0x20203243, c4: 0x20203443, d1: 0x20203144, d2: 0x20203244, d4: 0x20203444, d8: 0x20203844, r1: 0x20203152, r2: 0x20203252, r4: 0x20203452, r10: 0x20303152, r12: 0x20323152, avuy8888: 0x59555641, xvuy8888: 0x59555658, p030: 0x30333050 } as const

export const wlBuffer: Interface = {
  name: 'wl_buffer', version: 1,
  requests: [
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['release', '', [], 1, false]
  ],
}
export interface WlBufferRequests {
  destroy: () => void
}
export const wlBufferSend = {
  release: (to: Resource): void => { to.send(0) },
}

export const wlDataOffer: Interface = {
  name: 'wl_data_offer', version: 3,
  requests: [
    ['accept', 'u?s', [], 1, false],
    ['receive', 'sh', [], 1, false],
    ['destroy', '', [], 1, true],
    ['finish', '', [], 3, false],
    ['set_actions', 'uu', [], 3, false]
  ],
  events: [
    ['offer', 's', [], 1, false],
    ['source_actions', 'u', [], 3, false],
    ['action', 'u', [], 3, false]
  ],
}
export interface WlDataOfferRequests {
  accept: (serial: number, mimeType: string | null) => void
  receive: (mimeType: string, fd: PassedFile) => void
  destroy: () => void
  finish: () => void
  setActions: (dndActions: number, preferredAction: number) => void
}
export const wlDataOfferSend = {
  offer: (to: Resource, mimeType: string): void => { to.send(0, mimeType) },
  sourceActions: (to: Resource, sourceActions: number): void => { to.send(1, sourceActions) },
  action: (to: Resource, dndAction: number): void => { to.send(2, dndAction) },
}
export const wlDataOfferError = { invalidFinish: 0, invalidActionMask: 1, invalidAction: 2, invalidOffer: 3 } as const

export const wlDataSource: Interface = {
  name: 'wl_data_source', version: 3,
  requests: [
    ['offer', 's', [], 1, false],
    ['destroy', '', [], 1, true],
    ['set_actions', 'u', [], 3, false]
  ],
  events: [
    ['target', '?s', [], 1, false],
    ['send', 'sh', [], 1, false],
    ['cancelled', '', [], 1, false],
    ['dnd_drop_performed', '', [], 3, false],
    ['dnd_finished', '', [], 3, false],
    ['action', 'u', [], 3, false]
  ],
}
export interface WlDataSourceRequests {
  offer: (mimeType: string) => void
  destroy: () => void
  setActions: (dndActions: number) => void
}
export const wlDataSourceSend = {
  target: (to: Resource, mimeType: string | null): void => { to.send(0, mimeType) },
  send: (to: Resource, mimeType: string, fd: SentFile): void => { to.send(1, mimeType, fd) },
  cancelled: (to: Resource): void => { to.send(2) },
  dndDropPerformed: (to: Resource): void => { to.send(3) },
  dndFinished: (to: Resource): void => { to.send(4) },
  action: (to: Resource, dndAction: number): void => { to.send(5, dndAction) },
}
export const wlDataSourceError = { invalidActionMask: 0, invalidSource: 1 } as const

export const wlDataDevice: Interface = {
  name: 'wl_data_device', version: 3,
  requests: [
    ['start_drag', '?oo?ou', ['wl_data_source', 'wl_surface', 'wl_surface'], 1, false],
    ['set_selection', '?ou', ['wl_data_source'], 1, false],
    ['release', '', [], 2, true]
  ],
  events: [
    ['data_offer', 'n', ['wl_data_offer'], 1, false],
    ['enter', 'uoff?o', ['wl_surface', 'wl_data_offer'], 1, false],
    ['leave', '', [], 1, false],
    ['motion', 'uff', [], 1, false],
    ['drop', '', [], 1, false],
    ['selection', '?o', ['wl_data_offer'], 1, false]
  ],
}
export interface WlDataDeviceRequests {
  startDrag: (source: Resource | null, origin: Resource, icon: Resource | null, serial: number) => void
  setSelection: (source: Resource | null, serial: number) => void
  release: () => void
}
export const wlDataDeviceSend = {
  dataOffer: (to: Resource, id: Resource): void => { to.send(0, id) },
  enter: (to: Resource, serial: number, surface: Resource, x: number, y: number, id: Resource | null): void => { to.send(1, serial, surface, x, y, id) },
  leave: (to: Resource): void => { to.send(2) },
  motion: (to: Resource, time: number, x: number, y: number): void => { to.send(3, time, x, y) },
  drop: (to: Resource): void => { to.send(4) },
  selection: (to: Resource, id: Resource | null): void => { to.send(5, id) },
}
export const wlDataDeviceError = { role: 0, usedSource: 1 } as const

export const wlDataDeviceManager: Interface = {
  name: 'wl_data_device_manager', version: 3,
  requests: [
    ['create_data_source', 'n', ['wl_data_source'], 1, false],
    ['get_data_device', 'no', ['wl_data_device', 'wl_seat'], 1, false]
  ],
  events: [

  ],
}
export interface WlDataDeviceManagerRequests {
  createDataSource: (id: Resource) => void
  getDataDevice: (id: Resource, seat: Resource) => void
}
export const wlDataDeviceManagerDndAction = { none: 0, copy: 1, move: 2, ask: 4 } as const

export const wlShell: Interface = {
  name: 'wl_shell', version: 1,
  requests: [
    ['get_shell_surface', 'no', ['wl_shell_surface', 'wl_surface'], 1, false]
  ],
  events: [

  ],
}
export interface WlShellRequests {
  getShellSurface: (id: Resource, surface: Resource) => void
}
export const wlShellError = { role: 0 } as const

export const wlShellSurface: Interface = {
  name: 'wl_shell_surface', version: 1,
  requests: [
    ['pong', 'u', [], 1, false],
    ['move', 'ou', ['wl_seat'], 1, false],
    ['resize', 'ouu', ['wl_seat'], 1, false],
    ['set_toplevel', '', [], 1, false],
    ['set_transient', 'oiiu', ['wl_surface'], 1, false],
    ['set_fullscreen', 'uu?o', ['wl_output'], 1, false],
    ['set_popup', 'ouoiiu', ['wl_seat', 'wl_surface'], 1, false],
    ['set_maximized', '?o', ['wl_output'], 1, false],
    ['set_title', 's', [], 1, false],
    ['set_class', 's', [], 1, false]
  ],
  events: [
    ['ping', 'u', [], 1, false],
    ['configure', 'uii', [], 1, false],
    ['popup_done', '', [], 1, false]
  ],
}
export interface WlShellSurfaceRequests {
  pong: (serial: number) => void
  move: (seat: Resource, serial: number) => void
  resize: (seat: Resource, serial: number, edges: number) => void
  setToplevel: () => void
  setTransient: (parent: Resource, x: number, y: number, flags: number) => void
  setFullscreen: (method: number, framerate: number, output: Resource | null) => void
  setPopup: (seat: Resource, serial: number, parent: Resource, x: number, y: number, flags: number) => void
  setMaximized: (output: Resource | null) => void
  setTitle: (title: string) => void
  setClass: (class_: string) => void
}
export const wlShellSurfaceSend = {
  ping: (to: Resource, serial: number): void => { to.send(0, serial) },
  configure: (to: Resource, edges: number, width: number, height: number): void => { to.send(1, edges, width, height) },
  popupDone: (to: Resource): void => { to.send(2) },
}
export const wlShellSurfaceResize = { none: 0, top: 1, bottom: 2, left: 4, topLeft: 5, bottomLeft: 6, right: 8, topRight: 9, bottomRight: 10 } as const
export const wlShellSurfaceTransient = { inactive: 0x1 } as const
export const wlShellSurfaceFullscreenMethod = { default: 0, scale: 1, driver: 2, fill: 3 } as const

export const wlSurface: Interface = {
  name: 'wl_surface', version: 6,
  requests: [
    ['destroy', '', [], 1, true],
    ['attach', '?oii', ['wl_buffer'], 1, false],
    ['damage', 'iiii', [], 1, false],
    ['frame', 'n', ['wl_callback'], 1, false],
    ['set_opaque_region', '?o', ['wl_region'], 1, false],
    ['set_input_region', '?o', ['wl_region'], 1, false],
    ['commit', '', [], 1, false],
    ['set_buffer_transform', 'i', [], 2, false],
    ['set_buffer_scale', 'i', [], 3, false],
    ['damage_buffer', 'iiii', [], 4, false],
    ['offset', 'ii', [], 5, false]
  ],
  events: [
    ['enter', 'o', ['wl_output'], 1, false],
    ['leave', 'o', ['wl_output'], 1, false],
    ['preferred_buffer_scale', 'i', [], 6, false],
    ['preferred_buffer_transform', 'u', [], 6, false]
  ],
}
export interface WlSurfaceRequests {
  destroy: () => void
  attach: (buffer: Resource | null, x: number, y: number) => void
  damage: (x: number, y: number, width: number, height: number) => void
  frame: (callback: Resource) => void
  setOpaqueRegion: (region: Resource | null) => void
  setInputRegion: (region: Resource | null) => void
  commit: () => void
  setBufferTransform: (transform: number) => void
  setBufferScale: (scale: number) => void
  damageBuffer: (x: number, y: number, width: number, height: number) => void
  offset: (x: number, y: number) => void
}
export const wlSurfaceSend = {
  enter: (to: Resource, output: Resource): void => { to.send(0, output) },
  leave: (to: Resource, output: Resource): void => { to.send(1, output) },
  preferredBufferScale: (to: Resource, factor: number): void => { to.send(2, factor) },
  preferredBufferTransform: (to: Resource, transform: number): void => { to.send(3, transform) },
}
export const wlSurfaceError = { invalidScale: 0, invalidTransform: 1, invalidSize: 2, invalidOffset: 3, defunctRoleObject: 4 } as const

export const wlSeat: Interface = {
  name: 'wl_seat', version: 10,
  requests: [
    ['get_pointer', 'n', ['wl_pointer'], 1, false],
    ['get_keyboard', 'n', ['wl_keyboard'], 1, false],
    ['get_touch', 'n', ['wl_touch'], 1, false],
    ['release', '', [], 5, true]
  ],
  events: [
    ['capabilities', 'u', [], 1, false],
    ['name', 's', [], 2, false]
  ],
}
export interface WlSeatRequests {
  getPointer: (id: Resource) => void
  getKeyboard: (id: Resource) => void
  getTouch: (id: Resource) => void
  release: () => void
}
export const wlSeatSend = {
  capabilities: (to: Resource, capabilities: number): void => { to.send(0, capabilities) },
  name: (to: Resource, name: string): void => { to.send(1, name) },
}
export const wlSeatCapability = { pointer: 1, keyboard: 2, touch: 4 } as const
export const wlSeatError = { missingCapability: 0 } as const

export const wlPointer: Interface = {
  name: 'wl_pointer', version: 10,
  requests: [
    ['set_cursor', 'u?oii', ['wl_surface'], 1, false],
    ['release', '', [], 3, true]
  ],
  events: [
    ['enter', 'uoff', ['wl_surface'], 1, false],
    ['leave', 'uo', ['wl_surface'], 1, false],
    ['motion', 'uff', [], 1, false],
    ['button', 'uuuu', [], 1, false],
    ['axis', 'uuf', [], 1, false],
    ['frame', '', [], 5, false],
    ['axis_source', 'u', [], 5, false],
    ['axis_stop', 'uu', [], 5, false],
    ['axis_discrete', 'ui', [], 5, false],
    ['axis_value120', 'ui', [], 8, false],
    ['axis_relative_direction', 'uu', [], 9, false]
  ],
}
export interface WlPointerRequests {
  setCursor: (serial: number, surface: Resource | null, hotspotX: number, hotspotY: number) => void
  release: () => void
}
export const wlPointerSend = {
  enter: (to: Resource, serial: number, surface: Resource, surfaceX: number, surfaceY: number): void => { to.send(0, serial, surface, surfaceX, surfaceY) },
  leave: (to: Resource, serial: number, surface: Resource): void => { to.send(1, serial, surface) },
  motion: (to: Resource, time: number, surfaceX: number, surfaceY: number): void => { to.send(2, time, surfaceX, surfaceY) },
  button: (to: Resource, serial: number, time: number, button: number, state: number): void => { to.send(3, serial, time, button, state) },
  axis: (to: Resource, time: number, axis: number, value: number): void => { to.send(4, time, axis, value) },
  frame: (to: Resource): void => { to.send(5) },
  axisSource: (to: Resource, axisSource: number): void => { to.send(6, axisSource) },
  axisStop: (to: Resource, time: number, axis: number): void => { to.send(7, time, axis) },
  axisDiscrete: (to: Resource, axis: number, discrete: number): void => { to.send(8, axis, discrete) },
  axisValue120: (to: Resource, axis: number, value120: number): void => { to.send(9, axis, value120) },
  axisRelativeDirection: (to: Resource, axis: number, direction: number): void => { to.send(10, axis, direction) },
}
export const wlPointerError = { role: 0 } as const
export const wlPointerButtonState = { released: 0, pressed: 1 } as const
export const wlPointerAxis = { verticalScroll: 0, horizontalScroll: 1 } as const
export const wlPointerAxisSource = { wheel: 0, finger: 1, continuous: 2, wheelTilt: 3 } as const
export const wlPointerAxisRelativeDirection = { identical: 0, inverted: 1 } as const

export const wlKeyboard: Interface = {
  name: 'wl_keyboard', version: 10,
  requests: [
    ['release', '', [], 3, true]
  ],
  events: [
    ['keymap', 'uhu', [], 1, false],
    ['enter', 'uoa', ['wl_surface'], 1, false],
    ['leave', 'uo', ['wl_surface'], 1, false],
    ['key', 'uuuu', [], 1, false],
    ['modifiers', 'uuuuu', [], 1, false],
    ['repeat_info', 'ii', [], 4, false]
  ],
}
export interface WlKeyboardRequests {
  release: () => void
}
export const wlKeyboardSend = {
  keymap: (to: Resource, format: number, fd: SentFile, size: number): void => { to.send(0, format, fd, size) },
  enter: (to: Resource, serial: number, surface: Resource, keys: Uint8Array): void => { to.send(1, serial, surface, keys) },
  leave: (to: Resource, serial: number, surface: Resource): void => { to.send(2, serial, surface) },
  key: (to: Resource, serial: number, time: number, key: number, state: number): void => { to.send(3, serial, time, key, state) },
  modifiers: (to: Resource, serial: number, modsDepressed: number, modsLatched: number, modsLocked: number, group: number): void => { to.send(4, serial, modsDepressed, modsLatched, modsLocked, group) },
  repeatInfo: (to: Resource, rate: number, delay: number): void => { to.send(5, rate, delay) },
}
export const wlKeyboardKeymapFormat = { noKeymap: 0, xkbV1: 1 } as const
export const wlKeyboardKeyState = { released: 0, pressed: 1, repeated: 2 } as const

export const wlTouch: Interface = {
  name: 'wl_touch', version: 10,
  requests: [
    ['release', '', [], 3, true]
  ],
  events: [
    ['down', 'uuoiff', ['wl_surface'], 1, false],
    ['up', 'uui', [], 1, false],
    ['motion', 'uiff', [], 1, false],
    ['frame', '', [], 1, false],
    ['cancel', '', [], 1, false],
    ['shape', 'iff', [], 6, false],
    ['orientation', 'if', [], 6, false]
  ],
}
export interface WlTouchRequests {
  release: () => void
}
export const wlTouchSend = {
  down: (to: Resource, serial: number, time: number, surface: Resource, id: number, x: number, y: number): void => { to.send(0, serial, time, surface, id, x, y) },
  up: (to: Resource, serial: number, time: number, id: number): void => { to.send(1, serial, time, id) },
  motion: (to: Resource, time: number, id: number, x: number, y: number): void => { to.send(2, time, id, x, y) },
  frame: (to: Resource): void => { to.send(3) },
  cancel: (to: Resource): void => { to.send(4) },
  shape: (to: Resource, id: number, major: number, minor: number): void => { to.send(5, id, major, minor) },
  orientation: (to: Resource, id: number, orientation: number): void => { to.send(6, id, orientation) },
}

export const wlOutput: Interface = {
  name: 'wl_output', version: 4,
  requests: [
    ['release', '', [], 3, true]
  ],
  events: [
    ['geometry', 'iiiiissi', [], 1, false],
    ['mode', 'uiii', [], 1, false],
    ['done', '', [], 2, false],
    ['scale', 'i', [], 2, false],
    ['name', 's', [], 4, false],
    ['description', 's', [], 4, false]
  ],
}
export interface WlOutputRequests {
  release: () => void
}
export const wlOutputSend = {
  geometry: (to: Resource, x: number, y: number, physicalWidth: number, physicalHeight: number, subpixel: number, make: string, model: string, transform: number): void => { to.send(0, x, y, physicalWidth, physicalHeight, subpixel, make, model, transform) },
  mode: (to: Resource, flags: number, width: number, height: number, refresh: number): void => { to.send(1, flags, width, height, refresh) },
  done: (to: Resource): void => { to.send(2) },
  scale: (to: Resource, factor: number): void => { to.send(3, factor) },
  name: (to: Resource, name: string): void => { to.send(4, name) },
  description: (to: Resource, description: string): void => { to.send(5, description) },
}
export const wlOutputSubpixel = { unknown: 0, none: 1, horizontalRgb: 2, horizontalBgr: 3, verticalRgb: 4, verticalBgr: 5 } as const
export const wlOutputTransform = { normal: 0, '90': 1, '180': 2, '270': 3, flipped: 4, flipped90: 5, flipped180: 6, flipped270: 7 } as const
export const wlOutputMode = { current: 0x1, preferred: 0x2 } as const

export const wlRegion: Interface = {
  name: 'wl_region', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['add', 'iiii', [], 1, false],
    ['subtract', 'iiii', [], 1, false]
  ],
  events: [

  ],
}
export interface WlRegionRequests {
  destroy: () => void
  add: (x: number, y: number, width: number, height: number) => void
  subtract: (x: number, y: number, width: number, height: number) => void
}

export const wlSubcompositor: Interface = {
  name: 'wl_subcompositor', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['get_subsurface', 'noo', ['wl_subsurface', 'wl_surface', 'wl_surface'], 1, false]
  ],
  events: [

  ],
}
export interface WlSubcompositorRequests {
  destroy: () => void
  getSubsurface: (id: Resource, surface: Resource, parent: Resource) => void
}
export const wlSubcompositorError = { badSurface: 0, badParent: 1 } as const

export const wlSubsurface: Interface = {
  name: 'wl_subsurface', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['set_position', 'ii', [], 1, false],
    ['place_above', 'o', ['wl_surface'], 1, false],
    ['place_below', 'o', ['wl_surface'], 1, false],
    ['set_sync', '', [], 1, false],
    ['set_desync', '', [], 1, false]
  ],
  events: [

  ],
}
export interface WlSubsurfaceRequests {
  destroy: () => void
  setPosition: (x: number, y: number) => void
  placeAbove: (sibling: Resource) => void
  placeBelow: (sibling: Resource) => void
  setSync: () => void
  setDesync: () => void
}
export const wlSubsurfaceError = { badSurface: 0 } as const

export const wlFixes: Interface = {
  name: 'wl_fixes', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['destroy_registry', 'o', ['wl_registry'], 1, false]
  ],
  events: [

  ],
}
export interface WlFixesRequests {
  destroy: () => void
  destroyRegistry: (registry: Resource) => void
}
