// What passes between the display Worker and a program's decoder Worker.
import type { FromHost, ToHost } from '../../seams.ts'

export type ToDecoder =
  /** `takes`: the display tries a probe's frame in the context that composes (else the decoder makes one of its own). */
  | { type: 'start', translatorUrl: string, highs: number[], budget: SharedArrayBuffer, slot: number, program: number, takes: boolean }
  /** The answer to 'probe': whether the frame's colour arrived, null where the context cannot tell. */
  | { type: 'probed', id: number, arrived: boolean | null }
  /** A message of the program's socket. */
  | { type: 'from', message: FromHost }
  /** A commit has taken the frame, or it was dropped. */
  | { type: 'shown', token: number }
  | { type: 'unseen', high: number, on: boolean }
  | { type: 'gpu', allowed: boolean }
  | { type: 'highs', highs: number[] }
  | { type: 'end' }

export type FromDecoder =
  | { type: 'host', message: ToHost }
  | { type: 'frame', token: number, bitmap: ImageBitmap }
  | { type: 'watch', high: number }
  | { type: 'unwatch', high: number }
  | { type: 'gpu-ask' }
  | { type: 'probe', id: number, bitmap: ImageBitmap }
  | { type: 'more-highs' }
  | { type: 'log', text: string }
  /** For the person to read: the program draws no more. */
  | { type: 'lost', text: string }
  | { type: 'ended' }

/** The high halves of frame tokens a decoder is given at a time; it asks for more below half. */
export const HIGHS = 32
