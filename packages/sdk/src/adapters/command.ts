// The command adapter: starts and builds a project through the commands its `orivon.json` names.
import type { Adapter } from './types.ts'

export const commandAdapter: Adapter = {
  id: 'command',
  start () {
    throw new Error('command adapter: not built')
  },
  build () {
    throw new Error('command adapter: not built')
  }
}
