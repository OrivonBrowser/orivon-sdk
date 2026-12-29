// Written by scripts/protocols.mjs from the protocol XML of wayland and wayland-protocols (MIT). Do not edit.
import type { Interface, Resource } from '../object.js'
import type { PassedFile, SentFile } from '../../../seams.js'

export const zwpTabletManagerV2: Interface = {
  name: 'zwp_tablet_manager_v2', version: 2,
  requests: [
    ['get_tablet_seat', 'no', ['zwp_tablet_seat_v2', 'wl_seat'], 1, false],
    ['destroy', '', [], 1, true]
  ],
  events: [

  ],
}
export interface ZwpTabletManagerV2Requests {
  getTabletSeat: (tabletSeat: Resource, seat: Resource) => void
  destroy: () => void
}

export const zwpTabletSeatV2: Interface = {
  name: 'zwp_tablet_seat_v2', version: 2,
  requests: [
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['tablet_added', 'n', ['zwp_tablet_v2'], 1, false],
    ['tool_added', 'n', ['zwp_tablet_tool_v2'], 1, false],
    ['pad_added', 'n', ['zwp_tablet_pad_v2'], 1, false]
  ],
}
export interface ZwpTabletSeatV2Requests {
  destroy: () => void
}
export const zwpTabletSeatV2Send = {
  tabletAdded: (to: Resource, id: Resource): void => { to.send(0, id) },
  toolAdded: (to: Resource, id: Resource): void => { to.send(1, id) },
  padAdded: (to: Resource, id: Resource): void => { to.send(2, id) },
}

export const zwpTabletToolV2: Interface = {
  name: 'zwp_tablet_tool_v2', version: 2,
  requests: [
    ['set_cursor', 'u?oii', ['wl_surface'], 1, false],
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['type', 'u', [], 1, false],
    ['hardware_serial', 'uu', [], 1, false],
    ['hardware_id_wacom', 'uu', [], 1, false],
    ['capability', 'u', [], 1, false],
    ['done', '', [], 1, false],
    ['removed', '', [], 1, false],
    ['proximity_in', 'uoo', ['zwp_tablet_v2', 'wl_surface'], 1, false],
    ['proximity_out', '', [], 1, false],
    ['down', 'u', [], 1, false],
    ['up', '', [], 1, false],
    ['motion', 'ff', [], 1, false],
    ['pressure', 'u', [], 1, false],
    ['distance', 'u', [], 1, false],
    ['tilt', 'ff', [], 1, false],
    ['rotation', 'f', [], 1, false],
    ['slider', 'i', [], 1, false],
    ['wheel', 'fi', [], 1, false],
    ['button', 'uuu', [], 1, false],
    ['frame', 'u', [], 1, false]
  ],
}
export interface ZwpTabletToolV2Requests {
  setCursor: (serial: number, surface: Resource | null, hotspotX: number, hotspotY: number) => void
  destroy: () => void
}
export const zwpTabletToolV2Send = {
  type: (to: Resource, toolType: number): void => { to.send(0, toolType) },
  hardwareSerial: (to: Resource, hardwareSerialHi: number, hardwareSerialLo: number): void => { to.send(1, hardwareSerialHi, hardwareSerialLo) },
  hardwareIdWacom: (to: Resource, hardwareIdHi: number, hardwareIdLo: number): void => { to.send(2, hardwareIdHi, hardwareIdLo) },
  capability: (to: Resource, capability: number): void => { to.send(3, capability) },
  done: (to: Resource): void => { to.send(4) },
  removed: (to: Resource): void => { to.send(5) },
  proximityIn: (to: Resource, serial: number, tablet: Resource, surface: Resource): void => { to.send(6, serial, tablet, surface) },
  proximityOut: (to: Resource): void => { to.send(7) },
  down: (to: Resource, serial: number): void => { to.send(8, serial) },
  up: (to: Resource): void => { to.send(9) },
  motion: (to: Resource, x: number, y: number): void => { to.send(10, x, y) },
  pressure: (to: Resource, pressure: number): void => { to.send(11, pressure) },
  distance: (to: Resource, distance: number): void => { to.send(12, distance) },
  tilt: (to: Resource, tiltX: number, tiltY: number): void => { to.send(13, tiltX, tiltY) },
  rotation: (to: Resource, degrees: number): void => { to.send(14, degrees) },
  slider: (to: Resource, position: number): void => { to.send(15, position) },
  wheel: (to: Resource, degrees: number, clicks: number): void => { to.send(16, degrees, clicks) },
  button: (to: Resource, serial: number, button: number, state: number): void => { to.send(17, serial, button, state) },
  frame: (to: Resource, time: number): void => { to.send(18, time) },
}
export const zwpTabletToolV2Type = { pen: 0x140, eraser: 0x141, brush: 0x142, pencil: 0x143, airbrush: 0x144, finger: 0x145, mouse: 0x146, lens: 0x147 } as const
export const zwpTabletToolV2Capability = { tilt: 1, pressure: 2, distance: 3, rotation: 4, slider: 5, wheel: 6 } as const
export const zwpTabletToolV2ButtonState = { released: 0, pressed: 1 } as const
export const zwpTabletToolV2Error = { role: 0 } as const

export const zwpTabletV2: Interface = {
  name: 'zwp_tablet_v2', version: 2,
  requests: [
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['name', 's', [], 1, false],
    ['id', 'uu', [], 1, false],
    ['path', 's', [], 1, false],
    ['done', '', [], 1, false],
    ['removed', '', [], 1, false],
    ['bustype', 'u', [], 2, false]
  ],
}
export interface ZwpTabletV2Requests {
  destroy: () => void
}
export const zwpTabletV2Send = {
  name: (to: Resource, name: string): void => { to.send(0, name) },
  id: (to: Resource, vid: number, pid: number): void => { to.send(1, vid, pid) },
  path: (to: Resource, path: string): void => { to.send(2, path) },
  done: (to: Resource): void => { to.send(3) },
  removed: (to: Resource): void => { to.send(4) },
  bustype: (to: Resource, bustype: number): void => { to.send(5, bustype) },
}
export const zwpTabletV2Bustype = { usb: 3, bluetooth: 5, virtual: 6, serial: 17, i2c: 24 } as const

export const zwpTabletPadRingV2: Interface = {
  name: 'zwp_tablet_pad_ring_v2', version: 2,
  requests: [
    ['set_feedback', 'su', [], 1, false],
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['source', 'u', [], 1, false],
    ['angle', 'f', [], 1, false],
    ['stop', '', [], 1, false],
    ['frame', 'u', [], 1, false]
  ],
}
export interface ZwpTabletPadRingV2Requests {
  setFeedback: (description: string, serial: number) => void
  destroy: () => void
}
export const zwpTabletPadRingV2Send = {
  source: (to: Resource, source: number): void => { to.send(0, source) },
  angle: (to: Resource, degrees: number): void => { to.send(1, degrees) },
  stop: (to: Resource): void => { to.send(2) },
  frame: (to: Resource, time: number): void => { to.send(3, time) },
}
export const zwpTabletPadRingV2Source = { finger: 1 } as const

export const zwpTabletPadStripV2: Interface = {
  name: 'zwp_tablet_pad_strip_v2', version: 2,
  requests: [
    ['set_feedback', 'su', [], 1, false],
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['source', 'u', [], 1, false],
    ['position', 'u', [], 1, false],
    ['stop', '', [], 1, false],
    ['frame', 'u', [], 1, false]
  ],
}
export interface ZwpTabletPadStripV2Requests {
  setFeedback: (description: string, serial: number) => void
  destroy: () => void
}
export const zwpTabletPadStripV2Send = {
  source: (to: Resource, source: number): void => { to.send(0, source) },
  position: (to: Resource, position: number): void => { to.send(1, position) },
  stop: (to: Resource): void => { to.send(2) },
  frame: (to: Resource, time: number): void => { to.send(3, time) },
}
export const zwpTabletPadStripV2Source = { finger: 1 } as const

export const zwpTabletPadGroupV2: Interface = {
  name: 'zwp_tablet_pad_group_v2', version: 2,
  requests: [
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['buttons', 'a', [], 1, false],
    ['ring', 'n', ['zwp_tablet_pad_ring_v2'], 1, false],
    ['strip', 'n', ['zwp_tablet_pad_strip_v2'], 1, false],
    ['modes', 'u', [], 1, false],
    ['done', '', [], 1, false],
    ['mode_switch', 'uuu', [], 1, false],
    ['dial', 'n', ['zwp_tablet_pad_dial_v2'], 2, false]
  ],
}
export interface ZwpTabletPadGroupV2Requests {
  destroy: () => void
}
export const zwpTabletPadGroupV2Send = {
  buttons: (to: Resource, buttons: Uint8Array): void => { to.send(0, buttons) },
  ring: (to: Resource, ring: Resource): void => { to.send(1, ring) },
  strip: (to: Resource, strip: Resource): void => { to.send(2, strip) },
  modes: (to: Resource, modes: number): void => { to.send(3, modes) },
  done: (to: Resource): void => { to.send(4) },
  modeSwitch: (to: Resource, time: number, serial: number, mode: number): void => { to.send(5, time, serial, mode) },
  dial: (to: Resource, dial: Resource): void => { to.send(6, dial) },
}

export const zwpTabletPadV2: Interface = {
  name: 'zwp_tablet_pad_v2', version: 2,
  requests: [
    ['set_feedback', 'usu', [], 1, false],
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['group', 'n', ['zwp_tablet_pad_group_v2'], 1, false],
    ['path', 's', [], 1, false],
    ['buttons', 'u', [], 1, false],
    ['done', '', [], 1, false],
    ['button', 'uuu', [], 1, false],
    ['enter', 'uoo', ['zwp_tablet_v2', 'wl_surface'], 1, false],
    ['leave', 'uo', ['wl_surface'], 1, false],
    ['removed', '', [], 1, false]
  ],
}
export interface ZwpTabletPadV2Requests {
  setFeedback: (button: number, description: string, serial: number) => void
  destroy: () => void
}
export const zwpTabletPadV2Send = {
  group: (to: Resource, padGroup: Resource): void => { to.send(0, padGroup) },
  path: (to: Resource, path: string): void => { to.send(1, path) },
  buttons: (to: Resource, buttons: number): void => { to.send(2, buttons) },
  done: (to: Resource): void => { to.send(3) },
  button: (to: Resource, time: number, button: number, state: number): void => { to.send(4, time, button, state) },
  enter: (to: Resource, serial: number, tablet: Resource, surface: Resource): void => { to.send(5, serial, tablet, surface) },
  leave: (to: Resource, serial: number, surface: Resource): void => { to.send(6, serial, surface) },
  removed: (to: Resource): void => { to.send(7) },
}
export const zwpTabletPadV2ButtonState = { released: 0, pressed: 1 } as const

export const zwpTabletPadDialV2: Interface = {
  name: 'zwp_tablet_pad_dial_v2', version: 2,
  requests: [
    ['set_feedback', 'su', [], 1, false],
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['delta', 'i', [], 1, false],
    ['frame', 'u', [], 1, false]
  ],
}
export interface ZwpTabletPadDialV2Requests {
  setFeedback: (description: string, serial: number) => void
  destroy: () => void
}
export const zwpTabletPadDialV2Send = {
  delta: (to: Resource, value120: number): void => { to.send(0, value120) },
  frame: (to: Resource, time: number): void => { to.send(1, time) },
}

export const wpCursorShapeManagerV1: Interface = {
  name: 'wp_cursor_shape_manager_v1', version: 2,
  requests: [
    ['destroy', '', [], 1, true],
    ['get_pointer', 'no', ['wp_cursor_shape_device_v1', 'wl_pointer'], 1, false],
    ['get_tablet_tool_v2', 'no', ['wp_cursor_shape_device_v1', 'zwp_tablet_tool_v2'], 1, false]
  ],
  events: [

  ],
}
export interface WpCursorShapeManagerV1Requests {
  destroy: () => void
  getPointer: (cursorShapeDevice: Resource, pointer: Resource) => void
  getTabletToolV2: (cursorShapeDevice: Resource, tabletTool: Resource) => void
}

export const wpCursorShapeDeviceV1: Interface = {
  name: 'wp_cursor_shape_device_v1', version: 2,
  requests: [
    ['destroy', '', [], 1, true],
    ['set_shape', 'uu', [], 1, false]
  ],
  events: [

  ],
}
export interface WpCursorShapeDeviceV1Requests {
  destroy: () => void
  setShape: (serial: number, shape: number) => void
}
export const wpCursorShapeDeviceV1Shape = { default: 1, contextMenu: 2, help: 3, pointer: 4, progress: 5, wait: 6, cell: 7, crosshair: 8, text: 9, verticalText: 10, alias: 11, copy: 12, move: 13, noDrop: 14, notAllowed: 15, grab: 16, grabbing: 17, eResize: 18, nResize: 19, neResize: 20, nwResize: 21, sResize: 22, seResize: 23, swResize: 24, wResize: 25, ewResize: 26, nsResize: 27, neswResize: 28, nwseResize: 29, colResize: 30, rowResize: 31, allScroll: 32, zoomIn: 33, zoomOut: 34, dndAsk: 35, allResize: 36 } as const
export const wpCursorShapeDeviceV1Error = { invalidShape: 1 } as const

export const zwpPrimarySelectionDeviceManagerV1: Interface = {
  name: 'zwp_primary_selection_device_manager_v1', version: 1,
  requests: [
    ['create_source', 'n', ['zwp_primary_selection_source_v1'], 1, false],
    ['get_device', 'no', ['zwp_primary_selection_device_v1', 'wl_seat'], 1, false],
    ['destroy', '', [], 1, true]
  ],
  events: [

  ],
}
export interface ZwpPrimarySelectionDeviceManagerV1Requests {
  createSource: (id: Resource) => void
  getDevice: (id: Resource, seat: Resource) => void
  destroy: () => void
}

export const zwpPrimarySelectionDeviceV1: Interface = {
  name: 'zwp_primary_selection_device_v1', version: 1,
  requests: [
    ['set_selection', '?ou', ['zwp_primary_selection_source_v1'], 1, false],
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['data_offer', 'n', ['zwp_primary_selection_offer_v1'], 1, false],
    ['selection', '?o', ['zwp_primary_selection_offer_v1'], 1, false]
  ],
}
export interface ZwpPrimarySelectionDeviceV1Requests {
  setSelection: (source: Resource | null, serial: number) => void
  destroy: () => void
}
export const zwpPrimarySelectionDeviceV1Send = {
  dataOffer: (to: Resource, offer: Resource): void => { to.send(0, offer) },
  selection: (to: Resource, id: Resource | null): void => { to.send(1, id) },
}

export const zwpPrimarySelectionOfferV1: Interface = {
  name: 'zwp_primary_selection_offer_v1', version: 1,
  requests: [
    ['receive', 'sh', [], 1, false],
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['offer', 's', [], 1, false]
  ],
}
export interface ZwpPrimarySelectionOfferV1Requests {
  receive: (mimeType: string, fd: PassedFile) => void
  destroy: () => void
}
export const zwpPrimarySelectionOfferV1Send = {
  offer: (to: Resource, mimeType: string): void => { to.send(0, mimeType) },
}

export const zwpPrimarySelectionSourceV1: Interface = {
  name: 'zwp_primary_selection_source_v1', version: 1,
  requests: [
    ['offer', 's', [], 1, false],
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['send', 'sh', [], 1, false],
    ['cancelled', '', [], 1, false]
  ],
}
export interface ZwpPrimarySelectionSourceV1Requests {
  offer: (mimeType: string) => void
  destroy: () => void
}
export const zwpPrimarySelectionSourceV1Send = {
  send: (to: Resource, mimeType: string, fd: SentFile): void => { to.send(0, mimeType, fd) },
  cancelled: (to: Resource): void => { to.send(1) },
}

export const zwpTextInputV3: Interface = {
  name: 'zwp_text_input_v3', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['enable', '', [], 1, false],
    ['disable', '', [], 1, false],
    ['set_surrounding_text', 'sii', [], 1, false],
    ['set_text_change_cause', 'u', [], 1, false],
    ['set_content_type', 'uu', [], 1, false],
    ['set_cursor_rectangle', 'iiii', [], 1, false],
    ['commit', '', [], 1, false]
  ],
  events: [
    ['enter', 'o', ['wl_surface'], 1, false],
    ['leave', 'o', ['wl_surface'], 1, false],
    ['preedit_string', '?sii', [], 1, false],
    ['commit_string', '?s', [], 1, false],
    ['delete_surrounding_text', 'uu', [], 1, false],
    ['done', 'u', [], 1, false]
  ],
}
export interface ZwpTextInputV3Requests {
  destroy: () => void
  enable: () => void
  disable: () => void
  setSurroundingText: (text: string, cursor: number, anchor: number) => void
  setTextChangeCause: (cause: number) => void
  setContentType: (hint: number, purpose: number) => void
  setCursorRectangle: (x: number, y: number, width: number, height: number) => void
  commit: () => void
}
export const zwpTextInputV3Send = {
  enter: (to: Resource, surface: Resource): void => { to.send(0, surface) },
  leave: (to: Resource, surface: Resource): void => { to.send(1, surface) },
  preeditString: (to: Resource, text: string | null, cursorBegin: number, cursorEnd: number): void => { to.send(2, text, cursorBegin, cursorEnd) },
  commitString: (to: Resource, text: string | null): void => { to.send(3, text) },
  deleteSurroundingText: (to: Resource, beforeLength: number, afterLength: number): void => { to.send(4, beforeLength, afterLength) },
  done: (to: Resource, serial: number): void => { to.send(5, serial) },
}
export const zwpTextInputV3ChangeCause = { inputMethod: 0, other: 1 } as const
export const zwpTextInputV3ContentHint = { none: 0x0, completion: 0x1, spellcheck: 0x2, autoCapitalization: 0x4, lowercase: 0x8, uppercase: 0x10, titlecase: 0x20, hiddenText: 0x40, sensitiveData: 0x80, latin: 0x100, multiline: 0x200 } as const
export const zwpTextInputV3ContentPurpose = { normal: 0, alpha: 1, digits: 2, number: 3, phone: 4, url: 5, email: 6, name: 7, password: 8, pin: 9, date: 10, time: 11, datetime: 12, terminal: 13 } as const

export const zwpTextInputManagerV3: Interface = {
  name: 'zwp_text_input_manager_v3', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['get_text_input', 'no', ['zwp_text_input_v3', 'wl_seat'], 1, false]
  ],
  events: [

  ],
}
export interface ZwpTextInputManagerV3Requests {
  destroy: () => void
  getTextInput: (id: Resource, seat: Resource) => void
}

export const zwpPointerConstraintsV1: Interface = {
  name: 'zwp_pointer_constraints_v1', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['lock_pointer', 'noo?ou', ['zwp_locked_pointer_v1', 'wl_surface', 'wl_pointer', 'wl_region'], 1, false],
    ['confine_pointer', 'noo?ou', ['zwp_confined_pointer_v1', 'wl_surface', 'wl_pointer', 'wl_region'], 1, false]
  ],
  events: [

  ],
}
export interface ZwpPointerConstraintsV1Requests {
  destroy: () => void
  lockPointer: (id: Resource, surface: Resource, pointer: Resource, region: Resource | null, lifetime: number) => void
  confinePointer: (id: Resource, surface: Resource, pointer: Resource, region: Resource | null, lifetime: number) => void
}
export const zwpPointerConstraintsV1Error = { alreadyConstrained: 1 } as const
export const zwpPointerConstraintsV1Lifetime = { oneshot: 1, persistent: 2 } as const

export const zwpLockedPointerV1: Interface = {
  name: 'zwp_locked_pointer_v1', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['set_cursor_position_hint', 'ff', [], 1, false],
    ['set_region', '?o', ['wl_region'], 1, false]
  ],
  events: [
    ['locked', '', [], 1, false],
    ['unlocked', '', [], 1, false]
  ],
}
export interface ZwpLockedPointerV1Requests {
  destroy: () => void
  setCursorPositionHint: (surfaceX: number, surfaceY: number) => void
  setRegion: (region: Resource | null) => void
}
export const zwpLockedPointerV1Send = {
  locked: (to: Resource): void => { to.send(0) },
  unlocked: (to: Resource): void => { to.send(1) },
}

export const zwpConfinedPointerV1: Interface = {
  name: 'zwp_confined_pointer_v1', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['set_region', '?o', ['wl_region'], 1, false]
  ],
  events: [
    ['confined', '', [], 1, false],
    ['unconfined', '', [], 1, false]
  ],
}
export interface ZwpConfinedPointerV1Requests {
  destroy: () => void
  setRegion: (region: Resource | null) => void
}
export const zwpConfinedPointerV1Send = {
  confined: (to: Resource): void => { to.send(0) },
  unconfined: (to: Resource): void => { to.send(1) },
}

export const zwpRelativePointerManagerV1: Interface = {
  name: 'zwp_relative_pointer_manager_v1', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['get_relative_pointer', 'no', ['zwp_relative_pointer_v1', 'wl_pointer'], 1, false]
  ],
  events: [

  ],
}
export interface ZwpRelativePointerManagerV1Requests {
  destroy: () => void
  getRelativePointer: (id: Resource, pointer: Resource) => void
}

export const zwpRelativePointerV1: Interface = {
  name: 'zwp_relative_pointer_v1', version: 1,
  requests: [
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['relative_motion', 'uuffff', [], 1, false]
  ],
}
export interface ZwpRelativePointerV1Requests {
  destroy: () => void
}
export const zwpRelativePointerV1Send = {
  relativeMotion: (to: Resource, utimeHi: number, utimeLo: number, dx: number, dy: number, dxUnaccel: number, dyUnaccel: number): void => { to.send(0, utimeHi, utimeLo, dx, dy, dxUnaccel, dyUnaccel) },
}

export const zwpPointerGesturesV1: Interface = {
  name: 'zwp_pointer_gestures_v1', version: 3,
  requests: [
    ['get_swipe_gesture', 'no', ['zwp_pointer_gesture_swipe_v1', 'wl_pointer'], 1, false],
    ['get_pinch_gesture', 'no', ['zwp_pointer_gesture_pinch_v1', 'wl_pointer'], 1, false],
    ['release', '', [], 2, true],
    ['get_hold_gesture', 'no', ['zwp_pointer_gesture_hold_v1', 'wl_pointer'], 3, false]
  ],
  events: [

  ],
}
export interface ZwpPointerGesturesV1Requests {
  getSwipeGesture: (id: Resource, pointer: Resource) => void
  getPinchGesture: (id: Resource, pointer: Resource) => void
  release: () => void
  getHoldGesture: (id: Resource, pointer: Resource) => void
}

export const zwpPointerGestureSwipeV1: Interface = {
  name: 'zwp_pointer_gesture_swipe_v1', version: 2,
  requests: [
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['begin', 'uuou', ['wl_surface'], 1, false],
    ['update', 'uff', [], 1, false],
    ['end', 'uui', [], 1, false]
  ],
}
export interface ZwpPointerGestureSwipeV1Requests {
  destroy: () => void
}
export const zwpPointerGestureSwipeV1Send = {
  begin: (to: Resource, serial: number, time: number, surface: Resource, fingers: number): void => { to.send(0, serial, time, surface, fingers) },
  update: (to: Resource, time: number, dx: number, dy: number): void => { to.send(1, time, dx, dy) },
  end: (to: Resource, serial: number, time: number, cancelled: number): void => { to.send(2, serial, time, cancelled) },
}

export const zwpPointerGesturePinchV1: Interface = {
  name: 'zwp_pointer_gesture_pinch_v1', version: 2,
  requests: [
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['begin', 'uuou', ['wl_surface'], 1, false],
    ['update', 'uffff', [], 1, false],
    ['end', 'uui', [], 1, false]
  ],
}
export interface ZwpPointerGesturePinchV1Requests {
  destroy: () => void
}
export const zwpPointerGesturePinchV1Send = {
  begin: (to: Resource, serial: number, time: number, surface: Resource, fingers: number): void => { to.send(0, serial, time, surface, fingers) },
  update: (to: Resource, time: number, dx: number, dy: number, scale: number, rotation: number): void => { to.send(1, time, dx, dy, scale, rotation) },
  end: (to: Resource, serial: number, time: number, cancelled: number): void => { to.send(2, serial, time, cancelled) },
}

export const zwpPointerGestureHoldV1: Interface = {
  name: 'zwp_pointer_gesture_hold_v1', version: 3,
  requests: [
    ['destroy', '', [], 3, true]
  ],
  events: [
    ['begin', 'uuou', ['wl_surface'], 3, false],
    ['end', 'uui', [], 3, false]
  ],
}
export interface ZwpPointerGestureHoldV1Requests {
  destroy: () => void
}
export const zwpPointerGestureHoldV1Send = {
  begin: (to: Resource, serial: number, time: number, surface: Resource, fingers: number): void => { to.send(0, serial, time, surface, fingers) },
  end: (to: Resource, serial: number, time: number, cancelled: number): void => { to.send(1, serial, time, cancelled) },
}
