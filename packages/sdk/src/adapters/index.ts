// Which adapter starts and builds a project. One table, a row for each id, each row importing its adapter's file only when it
// is asked for.
import type { Project } from '../project.ts'
import type { Adapter } from './types.ts'

export const ADAPTER_ROWS: Readonly<Record<Adapter['id'], () => Promise<Adapter>>> = {
  vite: async () => (await import('./vite.ts')).viteAdapter,
  next: async () => (await import('./next.ts')).nextAdapter,
  webpack: async () => (await import('./webpack.ts')).webpackAdapter,
  esbuild: async () => (await import('./esbuild.ts')).esbuildAdapter,
  static: async () => (await import('./static.ts')).staticAdapter,
  command: async () => (await import('./command.ts')).commandAdapter
}

/** The adapter that starts and builds `project`. */
export function adapterFor (project: Project): Adapter {
  throw new Error('adapterFor: not built')
}
