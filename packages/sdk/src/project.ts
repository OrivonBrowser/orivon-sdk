// The project the command line works on: the folder, its `orivon.json` and `package.json`, and what the file asks of the
// SDK as distinct from what it says to the browser. `loadProject` reads a folder into one and never throws: what is wrong
// is a list of findings, as it is for the project file.
import type { Manifest } from '@orivon/contracts'
import type { Build, Gate, Listing } from './config.ts'
import type { Finding } from './findings.ts'

/** The `electron` block of `orivon.json`: an Electron app's source and the commands that build and start it. Every path starts at the folder that holds `orivon.json`. */
export interface ElectronSettings {
  /** The main process, as source. */
  main: string
  /** The preload script, as source. */
  preload?: string
  /** The built HTML page, or the pages: the first is the tab. */
  page: string | string[]
  /** The command that builds the app. */
  build: string
  /** The command that starts the app's own server, when it has one. */
  start?: string
  /** The sources of the app's utility processes. */
  processes?: string[]
  /** Files the app reads at run time, carried with the site. */
  files?: string[]
}

/** The keys of `orivon.json` that steer the SDK and are never written to the served manifest, with the defaults applied. */
export interface ProjectSettings {
  /** `react`, `vue`, `svelte`, `next`, `sveltekit`, `html` or another row of `frameworks.ts`. Left out: detected from the folder. */
  framework?: string
  /** `false`: capabilities come from the file only; detection still runs and warns. Default `true`. */
  detectPermissions: boolean
  /** `false`: the page reads as Node even when it imports `electron`. Default `true`. */
  identifyAsElectron: boolean
  /** Default: none. */
  electron?: ElectronSettings
  /** Replaces the build command and output folder of the framework's row. Left out: the row's own. */
  build?: Build
  /** Replaces the command that serves the project and the address it answers at (the `dev` key of `orivon-sdk.json`). Left out: the row's own. */
  start?: { command: string, url: string }
  /** Where `start` listens. Default `4780`. */
  port: number
  /** The output folder. Default `dist`, or `dist-orivon` with an `electron` block. */
  out: string
  /** The visitor page. Default `page`. */
  gate: Gate
  /** The folder that holds `.well-known/orivon.json`, for a site with no build. */
  site?: string
  /** The Store listing's fields, for an integration. */
  listing?: Listing
}

export interface Project {
  /** The folder of `orivon.json`, or the working folder when there is none. */
  dir: string
  /** The absolute path of `orivon.json`, `null` when absent. */
  file: string | null
  /** The SDK keys of the file, defaults applied. */
  settings: ProjectSettings
  /** The manifest keys of the file, as written. */
  manifestSource: Partial<Manifest>
  packageJson: Record<string, unknown> | null
  /** `<dir>/.orivon`. */
  stateDir: string
  /** `<dir>/<settings.out>`. */
  outDir: string
}

/** The project of a folder, or the findings that say what is wrong with its files: a project may come with warnings, and does not come when a file cannot be read. */
export interface ProjectResult {
  project?: Project
  findings: Finding[]
}

/** The project that `dir` holds. */
export function loadProject (dir: string): ProjectResult {
  throw new Error('loadProject: not built')
}
