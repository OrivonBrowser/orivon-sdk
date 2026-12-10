// The webpack adapter: starts and builds a project through its own webpack.
import type { Adapter } from './types.ts'

export const webpackAdapter: Adapter = {
  id: 'webpack',
  start () {
    throw new Error('webpack adapter: not built')
  },
  build () {
    throw new Error('webpack adapter: not built')
  }
}
