// The config the shim's Electron boot script reads: the files an assembled app is made of and how it identifies itself.
// The SDK keeps its own declaration of it, and it stays equal to the shim's `BootConfig`.

export interface BootConfig {
  schema: 1
  /** URLs relative to the site root. */
  runtime: string
  main: string
  preload: string | null
  /** The first is the tab. */
  pages: { path: string, hidden: boolean }[]
  /** Source path as `orivon.json` lists it, to the bundle's URL. */
  processes: Record<string, string>
  files: { index: string, stamp: string } | null
  identity: { electron: string, chrome: string, identify: boolean }
  /** `/orivon/app/.orivon/install/app`. */
  appPath: string
  mainDirname: string
}
