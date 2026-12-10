// The static adapter: serves a folder of pages as they are, and builds by copying them.
import type { Adapter } from './types.ts'

export const staticAdapter: Adapter = {
  id: 'static',
  start () {
    throw new Error('static adapter: not built')
  },
  build () {
    throw new Error('static adapter: not built')
  }
}
