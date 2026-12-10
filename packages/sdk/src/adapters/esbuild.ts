// The esbuild adapter: builds a project through its own esbuild, and serves what it writes.
import type { Adapter } from './types.ts'

export const esbuildAdapter: Adapter = {
  id: 'esbuild',
  start () {
    throw new Error('esbuild adapter: not built')
  },
  build () {
    throw new Error('esbuild adapter: not built')
  }
}
