// Which adapter starts and builds a project. One table, a row for each id, each row importing its adapter's file only when it
// is asked for; and the adapter of a project, by how `project.ts` says its site is made.
import { makingOf, siteOf } from '../project.ts'
import type { Project } from '../project.ts'
import { AdapterFailure } from './failure.ts'
import type { Adapter } from './types.ts'

export const ADAPTER_ROWS: Readonly<Record<Adapter['id'], () => Promise<Adapter>>> = {
  vite: async () => (await import('./vite.ts')).viteAdapter,
  next: async () => (await import('./next.ts')).nextAdapter,
  webpack: async () => (await import('./webpack.ts')).webpackAdapter,
  esbuild: async () => (await import('./esbuild.ts')).esbuildAdapter,
  static: async () => (await import('./static.ts')).staticAdapter,
  command: async () => (await import('./command.ts')).commandAdapter,
  electron: async () => (await import('../electron/adapter.ts')).electronAdapter
}

/**
 * The adapter that starts and builds `project`: the electron adapter for an Electron app, the project's own Vite for a Vite project,
 * the SDK's own for a folder of pages and for a site that is files already, and its commands for any other. Rejects with what `siteOf` finds for a project that
 * names nothing to make a site from.
 */
export async function adapterFor (project: Project): Promise<Adapter> {
  if (project.settings.site !== undefined) return ADAPTER_ROWS.static()
  const making = makingOf(project)
  if (making === undefined) throw new AdapterFailure(siteOf(project).findings)
  return ADAPTER_ROWS[making.maker]()
}
