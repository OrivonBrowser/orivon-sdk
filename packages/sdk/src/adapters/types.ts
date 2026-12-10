// What starts and builds a project: one adapter for each way a project makes its pages, all answering the same two calls.
import type { Project } from '../project.ts'

export interface AdapterContext {
  project: Project
  mode: 'start' | 'build'
  /** The shim's folder, from `shimRoot()`. */
  shim: string
  log (line: string): void
}

export interface Adapter {
  id: 'vite' | 'next' | 'webpack' | 'esbuild' | 'static' | 'command' | 'electron'
  /** Starts the project's server; `upstream` is `http://127.0.0.1:<port>`. */
  start (ctx: AdapterContext): Promise<{ upstream: string, close (): Promise<void> }>
  /** Builds the project; `rawDir` is under `project.stateDir`. */
  build (ctx: AdapterContext): Promise<{ rawDir: string }>
}
