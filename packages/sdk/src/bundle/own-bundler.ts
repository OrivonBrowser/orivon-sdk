// The SDK's own bundler: turns a page's, a main process's, a preload's or a process's source into scripts that run in a tab, with
// the shim's modules bundled in or shared with one runtime that the boot loads.
import type { Finding } from '../findings.ts'
import type { Project } from '../project.ts'

export interface OwnBundleInput {
  /** Output name without extension, to the absolute source file. */
  entries: Record<string, string>
  /** Absolute; each entry is written as `<name>.<hash>.js`. */
  outDir: string
  role: 'page' | 'main' | 'preload' | 'process'
  format: 'iife' | 'esm'
  /** `bundled`: shim modules inside the bundle. `shared`: stubs over the one runtime the boot loads. */
  shimModules: 'bundled' | 'shared'
  define: Record<string, string>
  alias: Record<string, string>
  /** What `__dirname` and `__filename` answer in each module. */
  dirname: 'main-folder' | 'source-folder' | null
}

/** A stand-in made for a package's built-in module that has no counterpart here, or for its native addon. */
export interface BundleNote {
  kind: 'unmapped-built-in' | 'native-addon'
  name: string
  file: string
  line: number
}

export interface OwnBundleResult {
  /** Entry name to the file written, relative to `outDir`. */
  files: Record<string, string>
  /** Absolute source files read, for rebuild-on-edit. */
  inputs: string[]
  topLevelAwait: boolean
  /** An unmapped built-in in the project's own files is one of these. */
  problems: Finding[]
  notes: BundleNote[]
}

export interface OwnBundler {
  bundle (input: OwnBundleInput): Promise<OwnBundleResult>
  close (): Promise<void>
}

/** The bundler for `project`: its own `esbuild` when it resolves one, else `esbuild-wasm`. `shim` is the shim's folder. */
export function ownBundler (project: Project, shim: string): Promise<OwnBundler> {
  throw new Error('ownBundler: not built')
}
