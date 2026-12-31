// What one program may make the display hold. It is counted over all of a program's connections, so that
// opening more of them gets it nothing more.

/** Connections a program may have open at once. */
export const MAX_CONNECTIONS = 64
/** Objects of all kinds, and of one kind where the table below names no other number. */
const MAX_OBJECTS = 1 << 16
const EACH = 4096
/** Pixels of the buffers its surfaces show: 512 MiB as textures. */
export const MAX_PIXELS = 1 << 27
/** Bytes copied of memory files that were written and never mapped. */
export const MAX_COPIED = 1 << 28

/** Kinds that cost more than an entry in a table, or are walked for every event. */
const FEW: Readonly<Record<string, number>> = {
  wl_surface: 512, wl_subsurface: 512, xdg_surface: 128, xwayland_surface_v1: 256, wl_buffer: 8192,
  // Wayland has no request that ends a registry, and starting EGL takes one: a program that starts it often gets EACH.
  wl_output: 64, wl_seat: 64, wl_keyboard: 64, wl_pointer: 64, wl_touch: 64,
  wl_data_device: 64, wl_data_source: 256, wl_data_offer: 256, zwp_primary_selection_device_v1: 64,
  zwp_primary_selection_source_v1: 256, zwp_primary_selection_offer_v1: 256, zwp_relative_pointer_v1: 64,
  zwp_text_input_v3: 64, zxdg_output_v1: 64,
}

export class Budget {
  private readonly counts = new Map<string, number>()
  private objects = 0
  private pixels = 0
  private copied = 0
  connections = 0

  /** Counts one more object of this kind, or answers false where there are too many. */
  take (kind: string): boolean {
    const count = this.counts.get(kind) ?? 0
    if (this.objects >= MAX_OBJECTS || count >= (FEW[kind] ?? EACH)) return false
    this.counts.set(kind, count + 1)
    this.objects++
    return true
  }

  give (kind: string): void {
    const count = this.counts.get(kind) ?? 0
    if (count === 0) return
    this.counts.set(kind, count - 1)
    this.objects--
  }

  /** Counts bytes copied (negative: given back), or answers false where there are too many. */
  copy (bytes: number): boolean {
    if (bytes > 0 && this.copied + bytes > MAX_COPIED) return false
    this.copied += bytes
    return true
  }

  /** A surface now shows `after` pixels where it showed `before`; false where that is too many. */
  show (before: number, after: number): boolean {
    if (after > before && this.pixels - before + after > MAX_PIXELS) return false
    this.pixels += after - before
    return true
  }
}

/** The 1x1 buffers of wp_single_pixel_buffer: one memory for a program, not one for each buffer. */
export class Pixels {
  private memory: WebAssembly.Memory | undefined
  private next = 0
  private readonly free: number[] = []

  /** Four bytes of its own; `release` gives them back. */
  take (bytes: readonly number[]): { memory: WebAssembly.Memory, address: number, release: () => void } {
    this.memory ??= new WebAssembly.Memory({ initial: 1, maximum: 1, shared: true })
    // The wl_buffer limit keeps this below the 16384 slots of one page.
    const address = this.free.pop() ?? this.next++ * 4
    new Uint8Array(this.memory.buffer).set(bytes, address)
    return { memory: this.memory, address, release: () => { this.free.push(address) } }
  }
}
