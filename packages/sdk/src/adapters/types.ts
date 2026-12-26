// What starts and builds a project: one adapter for each way a project makes its pages, all answering the same two calls.
import type { PageHook } from '../dev/proxy.ts'
import type { LoadedPlugins } from '../plugins/find.ts'
import type { LivePlugins } from '../plugins/live.ts'
import type { Project } from '../project.ts'

export interface AdapterContext {
  project: Project
  mode: 'start' | 'build'
  /** The shim's folder, from `shimRoot()`. */
  shim: string
  log (line: string): void
  /** The plugins the command loaded for `build`, whose findings it has said. */
  plugins?: LoadedPlugins
  /** Under `start`, the holder of the plugins: asked before each making, and it says when they changed. The command says its findings. */
  live?: LivePlugins
  /** Under `start`, the manifest the site is served with as it is now. */
  manifest?: () => Buffer | undefined
}

export interface Adapter {
  id: 'vite' | 'next' | 'static' | 'command' | 'electron' | 'server'
  /** Starts the project's server; `upstream` is `http://127.0.0.1:<port>`; `pages`, the hook the proxy in front of it changes each page with, where the adapter has one. */
  start (ctx: AdapterContext): Promise<{ upstream: string, close (): Promise<void>, pages?: PageHook }>
  /** Builds the project; `rawDir` is under `project.stateDir`. */
  build (ctx: AdapterContext): Promise<{ rawDir: string }>
}
