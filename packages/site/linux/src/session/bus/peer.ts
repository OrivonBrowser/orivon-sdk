// What the bus routes to: a program's connection, or an object the bus serves itself.

import type { SentFile } from '../../seams.js'
import type { Message } from '../wire/message.js'

export interface Peer {
  /** The unique name, `:1.N`; the bus driver's is its well-known one. */
  readonly unique: string
  deliver: (message: Message, files: readonly SentFile[]) => void
}
