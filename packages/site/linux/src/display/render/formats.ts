// The pixel formats of wl_shm that can be shown, by their protocol values.

/** How the shader reads a texel: as it is, with red and blue exchanged, and in either case with or without alpha. */
export const Order = { Rgba: 0, Bgra: 1, Bgr1: 2, Rgb1: 3 } as const
export type Order = typeof Order[keyof typeof Order]

export interface Format { bytes: 2 | 4, order: Order, opaque: boolean }

const formats = new Map<number, Format>([
  [0, { bytes: 4, order: Order.Bgra, opaque: false }],          // ARGB8888
  [1, { bytes: 4, order: Order.Bgr1, opaque: true }],           // XRGB8888
  [0x34324241, { bytes: 4, order: Order.Rgba, opaque: false }], // ABGR8888
  [0x34324258, { bytes: 4, order: Order.Rgb1, opaque: true }],  // XBGR8888
  [0x36314752, { bytes: 2, order: Order.Rgba, opaque: true }]   // RGB565
])

export const format = (code: number): Format | undefined => formats.get(code)
