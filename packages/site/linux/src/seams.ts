// The seams between the program host, the display Worker and the page. Every part is written against this file.

/** Kernel to server. */
export type FromHost =
  | { type: 'open', connection: number, pid: number }
  | { type: 'data', connection: number, bytes: Uint8Array, files: PassedFile[] }   // one sendmsg, never split or joined where it carries files
  | { type: 'close', connection: number }
  | { type: 'mapped', file: number, views: MemoryView[] }   // the program mapped, moved, resized or unmapped a passed memory file
  | { type: 'resized', file: number, size: number }
  /** The answer to `read`: a copy of what the file holds there, shorter where the file ends, empty for a file not held. */
  | { type: 'bytes', file: number, offset: number, bytes: Uint8Array }
  /** The program has read this many more bytes of what the server sent; said only for a connection that asked (`report`). */
  | { type: 'drained', connection: number, bytes: number }
/** Server to kernel. */
export type ToHost =
  | { type: 'data', connection: number, bytes: Uint8Array, files: SentFile[], report?: boolean }
  | { type: 'taken', connection: number, bytes: number }    // room again: the kernel holds a writer at 256 KiB not yet taken
  | { type: 'close', connection: number }
  | { type: 'release', file: number }
  /** For a memory file that was never mapped, so has no view to read it through. At most `READ_MOST` bytes. */
  | { type: 'read', file: number, offset: number, length: number }
/** What one `read` may ask for. */
export const READ_MOST = 16 * 1024 * 1024
export type PassedFile =
  | { file: number, kind: 'memory', size: number, views: MemoryView[] }
  | { file: number, kind: 'pipe', end: 'read' | 'write', port: MessagePort }  // Uint8Array messages; null is the end
  | { file: number, kind: 'other' }
export type SentFile =
  | { kind: 'memory', bytes: Uint8Array }        // arrives as a sealed memfd
  | { kind: 'pipe', end: 'read' | 'write', port: MessagePort }
/** Bytes [offset, offset + length) of the file are at `address` of `memory`. */
export interface MemoryView { memory: WebAssembly.Memory, address: number, offset: number, length: number }

export interface Rect { x: number, y: number, width: number, height: number }
export type Content =
  | { kind: 'pixels', views: () => MemoryView[], offset: number, stride: number, width: number, height: number, format: number }  // wl_shm format
  | { kind: 'bitmap', bitmap: ImageBitmap, width: number, height: number }  // premultiplied, top row first; the renderer closes it
export interface SurfaceState {
  id: number, content: Content | undefined, damage: Rect[]   // in content pixels
  scale: number, transform: number, source?: Rect, size: { width: number, height: number }   // size in window units
  input: Rect[] | undefined, opaque: Rect[]
  below: Placed[], above: Placed[]                            // subsurfaces
}
export interface Placed { surface: number, x: number, y: number }
export interface WindowState {
  id: number, surface: number, role: 'toplevel' | 'popup' | 'cursor' | 'drag'
  parent?: number, x: number, y: number, geometry: Rect
  title: string, appId: string, decorated: boolean, active: boolean, maximized: boolean, fullscreen: boolean
}
export interface Renderer {                                          // the renderer gives it, the Wayland server calls it
  surface (state: SurfaceState, uploaded: () => void): void   // `uploaded`: the content was read, wl_buffer.release may go
  drop (surface: number): void
  windows (back: readonly WindowState[]): void                // bottom to top
  hit (x: number, y: number): { window: number, surface: number, x: number, y: number, part: 'client' | 'title' | 'edge' | 'close' } | undefined
  resize (width: number, height: number, scale: number): void
  onFrame: (time: number) => void                             // once a drawn frame, never while the tab is hidden
}
export type InputEvent =                                             // the page sends it, the Wayland server turns it into wl_seat
  // `locked`: the browser had the pointer locked, so x and y are movement added up and no place.
  | { type: 'pointer', kind: 'move' | 'down' | 'up' | 'leave' | 'cancel', x: number, y: number, button: number, time: number, locked?: boolean }
  | { type: 'wheel', x: number, y: number, dx: number, dy: number, steps: boolean, time: number }
  | { type: 'touch', kind: 'down' | 'move' | 'up' | 'cancel', id: number, x: number, y: number, time: number }
  | { type: 'key', down: boolean, code: number, time: number }   // evdev key code
  | { type: 'modifiers', depressed: number, latched: number, locked: number, group: number }
  | { type: 'keymap', text: string }                          // XKB keymap text of the person's layout
  | { type: 'text', kind: 'preedit' | 'commit', text: string, cursor: number }
  | { type: 'focus', on: boolean }
  | { type: 'touchscreen' }                                   // the computer has one: the seat says it has touch
  | { type: 'unlocked' }                                      // the browser took the pointer lock away (Escape)
export interface ClipboardLink {                                     // between wire and page; types are MIME types
  offered (types: string[], read: (type: string) => Promise<Uint8Array>): void       // a program copied
  outside: { types: string[], read: (type: string) => Promise<Uint8Array> } | undefined
}

