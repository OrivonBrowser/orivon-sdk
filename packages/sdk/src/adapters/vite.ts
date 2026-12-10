// The Vite adapter: starts and builds a project through its own Vite.
import type { Adapter } from './types.ts'

export const viteAdapter: Adapter = {
  id: 'vite',
  start () {
    throw new Error('vite adapter: not built')
  },
  build () {
    throw new Error('vite adapter: not built')
  }
}
