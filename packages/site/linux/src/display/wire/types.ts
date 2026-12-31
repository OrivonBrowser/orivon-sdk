// What the display server is given by the display Worker around it, and what it tells it.
import type { ClipboardLink, Renderer } from '../../seams.js'

/** What only the page can do. Every member may be left out. */
export interface Shell {
  /** A CSS cursor name ('none' while the program draws its own), or a picture with its hot spot. */
  cursor?: (cursor: { name: string } | { image: ImageBitmap, x: number, y: number }) => void
  /** The title of the oldest window. */
  title?: (title: string) => void
  /** The windows put away, for the person to bring back (`restore`). */
  minimized?: (windows: readonly { id: number, title: string }[]) => void
  fullscreen?: (on: boolean) => void
  /** The program asked to hold the pointer: only its movement is used. */
  pointerLock?: (on: boolean) => void
  /** Where the focused text field has its caret, in canvas units; undefined when none takes text. */
  textInput?: (caret: { x: number, y: number, height: number } | undefined) => void
  wakeLock?: (on: boolean) => void
  /** The number of the program the keyboard belongs to. */
  keyboard?: (program: number | undefined) => void
  /** The number of a program whose first window is on the screen. */
  shown?: (program: number) => void
}

/** Frames of one decoder connection that no wl_buffer has taken yet. */
const PENDING = 8
/** Pixels of such frames, four bytes each on the card: of one connection, and of all. The newest of a connection stays. */
const PENDING_PIXELS = 64e6, ALL_PIXELS = 192e6
/** Frames drawn by the graphics decoders, waiting for the wl_buffer that shows them. */
export class Frames {
  private readonly bitmaps = new Map<number, ImageBitmap>()
  private readonly waiting = new Map<number, (() => void)[]>()
  /** Who is told when a frame is taken or dropped. */
  private readonly done = new Map<number, () => void>()
  // By the high half of a token: whether what that decoder connection draws is unseen, and who wants to know.
  private readonly hushed = new Map<number, boolean>()
  private readonly watchers = new Map<number, (quiet: boolean) => void>()

  /** `told` hears whether anything the connection `high` draws is seen; the answer undoes it. */
  watch (high: number, told: (quiet: boolean) => void): () => void {
    this.watchers.set(high, told)
    if (this.hushed.get(high) === true) told(true)
    return () => { this.watchers.delete(high); this.hushed.delete(high) }
  }

  quiet (high: number, on: boolean): void {
    if ((this.hushed.get(high) ?? false) === on || (this.hushed.size > 256 && !this.hushed.has(high))) return
    this.hushed.set(high, on)
    this.watchers.get(high)?.(on)
  }

  /** `token` is token_hi * 2^32 + token_lo. */
  set (token: number, bitmap: ImageBitmap, gone?: () => void): void {
    const old = this.bitmaps.get(token)
    if (old !== undefined) this.drop(token, old)
    this.bitmaps.set(token, bitmap)
    if (gone !== undefined) this.done.set(token, gone)
    this.trim(Math.floor(token / 2 ** 32))
    const waiters = this.waiting.get(token) ?? []
    this.waiting.delete(token)
    for (const run of waiters) run()
  }

  /** A connection that draws and never shows what it drew keeps its own newest few, and costs no other its frames; only
   *  past the bound of all does the oldest of whoever drew it go. */
  private trim (high: number): void {
    const size = (b: ImageBitmap): number => b.width * b.height || 0
    const own = [...this.bitmaps].filter(([other]) => Math.floor(other / 2 ** 32) === high)
    let count = 0, pixels = 0
    for (const [token, bitmap] of own.reverse()) {
      pixels += size(bitmap)
      if (++count > 1 && (count > PENDING || pixels > PENDING_PIXELS)) this.drop(token, bitmap)
    }
    let all = [...this.bitmaps.values()].reduce((sum, b) => sum + size(b), 0)
    for (const [token, bitmap] of this.bitmaps) {
      if (this.bitmaps.size <= 256 && (all <= ALL_PIXELS || this.bitmaps.size <= 1)) break
      all -= size(bitmap)
      this.drop(token, bitmap)
    }
  }

  /** The decoder behind `high` is gone: no commit can name its frames any more, and they hold memory of the card. */
  discard (high: number): void {
    for (const [token, bitmap] of this.bitmaps) if (Math.floor(token / 2 ** 32) === high) this.drop(token, bitmap)
  }

  private drop (token: number, bitmap: ImageBitmap): void {
    bitmap.close()
    this.forget(token)
  }

  private forget (token: number): void {
    this.bitmaps.delete(token)
    const gone = this.done.get(token)
    this.done.delete(token)
    gone?.()
  }

  take (token: number): ImageBitmap | undefined {
    const found = this.bitmaps.get(token)
    if (found !== undefined) this.forget(token)
    return found
  }

  has (token: number): boolean { return this.bitmaps.has(token) }

  /** Runs `run` when the frame arrives, or after `ms` without it. */
  when (token: number, ms: number, run: () => void): void {
    let done = false
    const once = (): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      const others = (this.waiting.get(token) ?? []).filter(w => w !== once)
      if (others.length > 0) this.waiting.set(token, others)
      else this.waiting.delete(token)
      run()
    }
    const timer = setTimeout(once, ms)
    this.waiting.set(token, [...this.waiting.get(token) ?? [], once])
  }
}

/** What a renderer may also know of what is seen. One without it reads everything at once. */
export interface Seeing {
  seen?: (on: boolean) => void
  unseen?: (surface: number) => boolean
  read?: (surface: number) => void
  onSeen?: () => void
}

export interface Options {
  renderer: Renderer & Seeing
  shell?: Shell
  clipboard?: ClipboardLink
  /** wl_shm formats the renderer reads; argb8888 and xrgb8888 are always offered. */
  formats?: readonly number[]
  /** Where a program's protocol faults and unsupported requests are said. */
  report?: (text: string) => void
}

/** The server's end of a socket of the program host. */
export interface Port {
  postMessage: (message: unknown, transfer: MessagePort[]) => void
  onmessage: ((event: MessageEvent) => void) | null
  close?: () => void
}
