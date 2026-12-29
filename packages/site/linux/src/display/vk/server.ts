// Vulkan's side of the socket named by ORIVON_GPU: the display's GPU server hands over each connection
// that says "vk", with the ring's memory file.

import type { FromHost, ToHost } from '../../seams.ts'
import { VkConnection, type VkOptions } from './index.ts'

export type VkServices = Pick<VkOptions, 'gpu' | 'translator' | 'frames' | 'log' | 'probe'> & { send: (message: ToHost) => void }

export interface Api {
  /** `tokenHigh` is this connection's number; `message` is the one that said "vk". */
  open: (connection: number, tokenHigh: number, message: Extract<FromHost, { type: 'data' }>) => { receive: (m: FromHost) => void, close: () => void, hush?: (on: boolean) => void }
}

/** Each connection has a device of its own. */
const MAX_OPEN = 8

export function vkApi (services: VkServices): Api {
  let live = 0
  return {
    open (connection, tokenHigh, message) {
      const file = message.files[0]
      const view = file?.kind === 'memory' ? file.views[0] : undefined
      if (file?.kind !== 'memory' || view === undefined || live >= MAX_OPEN) {
        services.log(live >= MAX_OPEN ? `orivon vulkan: more than ${MAX_OPEN} connections` : 'orivon vulkan: a connection with no ring is closed')
        if (file !== undefined) services.send({ type: 'release', file: file.file })
        services.send({ type: 'close', connection })
        return { receive: () => {}, close: () => {} }
      }
      const { send, ...options } = services
      const vk = new VkConnection({ ...options, memory: view.memory, address: view.address, conn: tokenHigh })
      live++
      let closed = false
      // One that ends by a fault of its own gives back the card's memory and its place at once.
      const end = (): void => {
        if (closed) return
        closed = true
        live--
        vk.close()
        send({ type: 'release', file: file.file })
      }
      void vk.ended.then(() => { end(); send({ type: 'close', connection }) })
      return {
        // The ring stays where the program mapped it, and after its first message the socket says nothing.
        receive: () => {},
        hush: (on) => { vk.hush(on) },
        close: end,
      }
    },
  }
}
