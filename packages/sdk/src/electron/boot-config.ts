// The config the shim's Electron boot script reads: the files an assembled app is made of and how it identifies itself.
// The SDK keeps its own declaration of it, and it stays equal to the shim's `BundleRef` and `BootConfig`.

/** One bundle the boot loads: `iife` as a classic script, `esm` (a bundle with top-level await) through `import()`. */
export interface BundleRef {
  /** Relative to the site root, as every URL here. */
  url: string
  format: 'iife' | 'esm'
}

export interface BootConfig {
  schema: 1
  /** The one shared runtime, a classic script. */
  runtime: string
  /** The main process's bundle. A page with no main has no boot. */
  main: BundleRef
  preload: BundleRef | null
  /** The first is the tab. `require`: the page's scripts call `require`, so the boot installs `window.require`. */
  pages: { path: string, hidden: boolean, require: boolean }[]
  /** Source path as `orivon.json` lists it, to its bundle. */
  processes: Record<string, BundleRef>
  /** The script the Worker of every process starts from, `@orivon/shim/electron/utility-process`. A build that lists no process leaves it out. */
  processRuntime?: string
  /** `true` while `start` serves the page: a main that opens no window is then shown in the page. */
  dev: boolean
  files: { index: string, stamp: string } | null
  identity: { electron: string, chrome: string, identify: boolean }
  /** `/orivon/app/.orivon/install/app`. */
  appPath: string
  mainDirname: string
}
