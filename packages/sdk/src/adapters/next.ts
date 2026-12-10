// The Next.js adapter: starts and builds a project through its own Next.js.
import type { Adapter } from './types.ts'

export const nextAdapter: Adapter = {
  id: 'next',
  start () {
    throw new Error('next adapter: not built')
  },
  build () {
    throw new Error('next adapter: not built')
  }
}
