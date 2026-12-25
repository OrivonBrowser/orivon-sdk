// The config the shim's Electron boot script reads: the files an assembled app is made of and how it identifies itself,
// and the index of the files it packs. The SDK keeps its own declaration of them, and it stays equal to the shim's
// `BundleRef`, `BootConfig`, `PackedFile` and `FilesIndex`.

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
  /** Whether the first window's pages run in frames of the tab. No build writes it: left out, the boot decides. */
  pageFrames?: boolean
  /** Source path as `orivon.json` lists it, to its bundle. */
  processes: Record<string, BundleRef>
  /** Each script the app registers with `session.registerPreloadScript`, to its bundle. No build writes it: the boot refuses a path not listed. */
  preloads?: Record<string, BundleRef> | undefined
  /** The script the Worker of every process starts from, `orivon-shim/electron/utility-process`. A build that lists no process leaves it out. */
  processRuntime?: string
  /** `true` while `start` serves the page: a main that opens no window is then shown in the page. */
  dev: boolean
  files: { index: string, stamp: string } | null
  identity: { electron: string, chrome: string, identify: boolean }
  /** `/orivon/app/.orivon/install/app`. */
  appPath: string
  mainDirname: string
  /** Files of the app's source tree, from `appPath`, that `require.resolve` answers though the page's files hold none of them. */
  sources?: string[]
  /** The program the app starts first, started while the page loads. */
  early?: {
    /** `orivon-electron/program-kernel.<hash>.js`: the script its Worker starts from, `orivon-shim/electron/program-kernel`. */
    kernel: string
    /** The program, from the site's root. */
    command: string
    argv0: string
    /** The arguments known before the app asks: the first is the file the program is to run. */
    args: string[]
    env: Record<string, string>
    cwd: string
    /** The descriptors past stderr that are pipes. */
    pipes: number[]
    /** The SHA-256 of the program's bytes, in hex. */
    sha256: string
    /** Files the program sees among the app's: `path` absolute, below `/orivon/app`; `url` from the site's root. */
    files: { path: string, url: string, sha256: string }[]
  }
}

/** One packed file of `electron.files`. */
export interface PackedFile {
  /** Where the app reads it, under the app path: segments joined by `/`, none of them empty, `.` or `..`. No path is listed twice, and none is also a folder of another. */
  path: string
  /** In bytes. */
  size: number
  /** Tells one content of the file from another: a file whose hash is the one written before is not written again. A digest of the bytes, in a form of the build's choosing; the boot only compares it. */
  hash: string
  /** Which part holds the file's first byte, counted from 0 in `FilesIndex.parts`. */
  part: number
  /** Where in that part the first byte lies. An empty file names the place its first byte would have. */
  offset: number
}

/** The index of the packed files: the JSON file `BootConfig.files.index` names. */
export interface FilesIndex {
  schema: 1
  /** Names this set of files: equal to `BootConfig.files.stamp`, and different whenever any file, path or part is. */
  stamp: string
  /** The parts in order, each with its URL (relative to the site root) and its size in bytes, from 1 to `FILES_PART_BYTES`. Their sizes add up to the files' sizes. */
  parts: { url: string, size: number }[]
  /** The files, in the order their bytes lie in the parts. */
  files: PackedFile[]
}
