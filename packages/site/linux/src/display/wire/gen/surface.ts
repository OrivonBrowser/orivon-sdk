// Written by scripts/protocols.mjs from the protocol XML of wayland and wayland-protocols (MIT). Do not edit.
import type { Interface, Resource } from '../object.js'

export const wpViewporter: Interface = {
  name: 'wp_viewporter', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['get_viewport', 'no', ['wp_viewport', 'wl_surface'], 1, false]
  ],
  events: [

  ],
}
export interface WpViewporterRequests {
  destroy: () => void
  getViewport: (id: Resource, surface: Resource) => void
}
export const wpViewporterError = { viewportExists: 0 } as const

export const wpViewport: Interface = {
  name: 'wp_viewport', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['set_source', 'ffff', [], 1, false],
    ['set_destination', 'ii', [], 1, false]
  ],
  events: [

  ],
}
export interface WpViewportRequests {
  destroy: () => void
  setSource: (x: number, y: number, width: number, height: number) => void
  setDestination: (width: number, height: number) => void
}
export const wpViewportError = { badValue: 0, badSize: 1, outOfBuffer: 2, noSurface: 3 } as const

export const wpPresentation: Interface = {
  name: 'wp_presentation', version: 2,
  requests: [
    ['destroy', '', [], 1, true],
    ['feedback', 'on', ['wl_surface', 'wp_presentation_feedback'], 1, false]
  ],
  events: [
    ['clock_id', 'u', [], 1, false]
  ],
}
export interface WpPresentationRequests {
  destroy: () => void
  feedback: (surface: Resource, callback: Resource) => void
}
export const wpPresentationSend = {
  clockId: (to: Resource, clkId: number): void => { to.send(0, clkId) },
}
export const wpPresentationError = { invalidTimestamp: 0, invalidFlag: 1 } as const

export const wpPresentationFeedback: Interface = {
  name: 'wp_presentation_feedback', version: 2,
  requests: [

  ],
  events: [
    ['sync_output', 'o', ['wl_output'], 1, false],
    ['presented', 'uuuuuuu', [], 1, true],
    ['discarded', '', [], 1, true]
  ],
}
export interface WpPresentationFeedbackRequests {
}
export const wpPresentationFeedbackSend = {
  syncOutput: (to: Resource, output: Resource): void => { to.send(0, output) },
  presented: (to: Resource, tvSecHi: number, tvSecLo: number, tvNsec: number, refresh: number, seqHi: number, seqLo: number, flags: number): void => { to.send(1, tvSecHi, tvSecLo, tvNsec, refresh, seqHi, seqLo, flags) },
  discarded: (to: Resource): void => { to.send(2) },
}
export const wpPresentationFeedbackKind = { vsync: 0x1, hwClock: 0x2, hwCompletion: 0x4, zeroCopy: 0x8 } as const

export const wpFractionalScaleManagerV1: Interface = {
  name: 'wp_fractional_scale_manager_v1', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['get_fractional_scale', 'no', ['wp_fractional_scale_v1', 'wl_surface'], 1, false]
  ],
  events: [

  ],
}
export interface WpFractionalScaleManagerV1Requests {
  destroy: () => void
  getFractionalScale: (id: Resource, surface: Resource) => void
}
export const wpFractionalScaleManagerV1Error = { fractionalScaleExists: 0 } as const

export const wpFractionalScaleV1: Interface = {
  name: 'wp_fractional_scale_v1', version: 1,
  requests: [
    ['destroy', '', [], 1, true]
  ],
  events: [
    ['preferred_scale', 'u', [], 1, false]
  ],
}
export interface WpFractionalScaleV1Requests {
  destroy: () => void
}
export const wpFractionalScaleV1Send = {
  preferredScale: (to: Resource, scale: number): void => { to.send(0, scale) },
}

export const wpSinglePixelBufferManagerV1: Interface = {
  name: 'wp_single_pixel_buffer_manager_v1', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['create_u32_rgba_buffer', 'nuuuu', ['wl_buffer'], 1, false]
  ],
  events: [

  ],
}
export interface WpSinglePixelBufferManagerV1Requests {
  destroy: () => void
  createU32RgbaBuffer: (id: Resource, r: number, g: number, b: number, a: number) => void
}

export const zwpIdleInhibitManagerV1: Interface = {
  name: 'zwp_idle_inhibit_manager_v1', version: 1,
  requests: [
    ['destroy', '', [], 1, true],
    ['create_inhibitor', 'no', ['zwp_idle_inhibitor_v1', 'wl_surface'], 1, false]
  ],
  events: [

  ],
}
export interface ZwpIdleInhibitManagerV1Requests {
  destroy: () => void
  createInhibitor: (id: Resource, surface: Resource) => void
}

export const zwpIdleInhibitorV1: Interface = {
  name: 'zwp_idle_inhibitor_v1', version: 1,
  requests: [
    ['destroy', '', [], 1, true]
  ],
  events: [

  ],
}
export interface ZwpIdleInhibitorV1Requests {
  destroy: () => void
}

export const orivonFramesV1: Interface = {
  name: 'orivon_frames_v1', version: 1,
  requests: [
    ['create_buffer', 'nuuii', ['wl_buffer'], 1, false]
  ],
  events: [

  ],
}
export interface OrivonFramesV1Requests {
  createBuffer: (id: Resource, tokenHi: number, tokenLo: number, width: number, height: number) => void
}
