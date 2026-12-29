// What the sound server, the page and the worklet say to each other. The program's side is the PulseAudio protocol.

import type { FromHost } from '../seams.ts'

/** What the kernel says to the server: the seam's messages, `drained` among them. */
export type FromKernel = FromHost

export type ToWorklet =
  | { type: 'bell', buffer: SharedArrayBuffer }
  | { type: 'add', id: number, buffer: SharedArrayBuffer }
  | { type: 'remove', id: number }
  | { type: 'mic', buffer: SharedArrayBuffer | undefined }

/** `running`: the worklet consumes. `blocked`: no press yet, so the server keeps time itself. */
export type ContextState = 'running' | 'blocked' | 'suspended'

export type PageToServer =
  | { type: 'worklet', port: MessagePort }
  | { type: 'context', rate: number, latency: number, state: ContextState }
  | { type: 'connect', port: MessagePort, program?: number, early?: readonly FromKernel[] }
  | { type: 'ended', program: number }
  | { type: 'microphone', granted: boolean, latency: number, missing?: boolean }

export type ServerToPage =
  | { type: 'busy', busy: boolean }
  | { type: 'record', on: boolean }
  | { type: 'latency' }
