/// <reference types="@webgpu/types" />
// What the page and the display Worker say to each other. The Wayland server's side of it is `DisplayServer`.

import type { ClipboardLink, InputEvent } from '../seams.js'

export interface Size { width: number, height: number, scale: number }

/** A cursor as CSS names it (`default`, `text`, `none`, ...), or a picture of its own with its hot spot. */
export type Cursor = { name: string } | { image: ImageBitmap, x: number, y: number }

/** Where the program's focused text field has its caret, in window units; undefined where none takes text. */
export type TextCaret = { x: number, y: number, height: number } | undefined

export interface MinimizedWindow { id: number, title: string }

export interface ClipboardItemBytes { type: string, bytes: Uint8Array }

export type ToDisplay =
  | { type: 'start', canvas: OffscreenCanvas, size: Size, visible: boolean }
  | { type: 'connect', path: string, program: number, port: MessagePort }
  | { type: 'ended', program: number }
  | { type: 'input', event: InputEvent }
  | { type: 'resize', size: Size }
  | { type: 'visible', on: boolean }
  | { type: 'started', moment: number }
  | { type: 'fullscreen', on: boolean }
  | { type: 'drop', x: number, y: number, uris: string[], text?: Record<string, string> }
  | { type: 'clipboard-outside', items: ClipboardItemBytes[] }
  | { type: 'clipboard-read', id: number, mime: string }
  | { type: 'restore', window: number }
  | { type: 'gpu', allowed: boolean }
  | { type: 'close' }

export type FromDisplay =
  | { type: 'title', title: string }
  | { type: 'minimized', windows: MinimizedWindow[] }
  | { type: 'cursor', cursor: Cursor }
  | { type: 'fullscreen', on: boolean }
  | { type: 'pointer-lock', on: boolean }
  | { type: 'wake-lock', on: boolean }
  | { type: 'open', url: string }
  | { type: 'keyboard', program: number | undefined }
  | { type: 'shown', program: number }
  | { type: 'text-input', caret: TextCaret }
  | { type: 'clipboard-offer', types: string[] }
  | { type: 'clipboard-data', id: number, bytes: Uint8Array | undefined }
  | { type: 'gpu-ask', there: boolean }
  | { type: 'error', message: string }

/**
 * What the display Worker's parts may ask of the page: a Wayland server's `shell`, with `clipboard` as its clipboard.
 */
export interface PageLink {
  clipboard: ClipboardLink
  /** The graphics card, once the person let the page have it: asked for at the first call. */
  gpu (): Promise<GPU | undefined>
  title (title: string): void
  minimized (windows: readonly MinimizedWindow[]): void
  cursor (cursor: Cursor): void
  fullscreen (on: boolean): void
  /** A game holds the pointer: only its movement counts, and positions go on past the canvas. */
  pointerLock (on: boolean): void
  /** Something plays: the screen stays on. */
  wakeLock (on: boolean): void
  open (url: string): void
  /** The number of the program the keyboard belongs to. */
  keyboard (program: number | undefined): void
  /** The first window of the program of this number is on the screen. */
  shown (program: number): void
  textInput (caret: TextCaret): void
  error (message: string): void
}

/** The Wayland server with its renderer and decoders, as the page drives it. */
export interface DisplayServer {
  /** A program's side of the socket at `path`; `FromHost` messages arrive on `port`. */
  connect (path: string, port: MessagePort, program: number): void
  ended (program: number): void
  input (event: InputEvent): void
  resize (width: number, height: number, scale: number): void
  visible (on: boolean): void
  /** The person brings back a window put away. */
  restore? (window: number): void
  /** The browser entered or left fullscreen. */
  fullscreen (on: boolean): void
  /** Files the person dropped at (x, y), as `file:` URIs in the programs' files. */
  drop (x: number, y: number, uris: readonly string[], text?: Readonly<Record<string, string>>): void
  /** `clipboard.outside` of the page's link is new. */
  clipboardChanged? (): void
  close (): void
}

export type CreateServer = (canvas: OffscreenCanvas, page: PageLink, size: Size) => DisplayServer | Promise<DisplayServer>
