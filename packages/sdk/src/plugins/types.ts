// What a plugin of the SDK is given and what it answers. A package is a plugin when its package.json holds
// `"orivon": { "plugin": "./plugin/index.js" }`, a path below the package; the module's default export is the `Plugin`.
// Types only, and the number of the interface they are.

export const PLUGIN_API = 1

export interface Plugin {
  readonly api: 1
  setup (app: PluginApp): PluginSetup | Promise<PluginSetup>
}

export interface PluginApp {
  /** The folder that holds orivon.json, absolute. */
  readonly dir: string
  readonly mode: 'start' | 'build' | 'check'
  /** What orivon.json writes for this plugin: `plugins["<package>"]`, `{}` when nothing. */
  readonly options: Readonly<Record<string, unknown>>
  readonly env: Readonly<Record<string, string | undefined>>
  /** Where the site serves the plugin's files, from its root: `/orivon-plugins/<package>/` (a scope's `@` and `/` kept: `/orivon-plugins/@a/b/`). */
  readonly address: string
  /** The folder the app's source tree has while it runs: `/orivon/app/.orivon/install/app` for an Electron app, `/orivon/app` for any other site. */
  readonly appPath: string
  /** A folder of the plugin's own in the project's state folder (`.orivon/plugins/<package>/`), there when `setup` runs and kept between runs. */
  readonly scratch: string
  /** The Electron parts orivon.json names, from `dir`; left out for a site that is no Electron app. */
  readonly electron?: { readonly main: string, readonly preload?: string, readonly processes: readonly string[] }
  /** The server orivon.json names; left out for any other site. */
  readonly server?: { readonly run: string, readonly with: string, readonly port: number, readonly args: readonly string[], readonly env: Readonly<Record<string, string>>, readonly files: readonly string[] }
  /**
   * The program of the terminal orivon.json names; left out for any other site. `kind` is what the page is for it: a command, a
   * full-`screen` program or a service.
   */
  readonly terminal?: { readonly run: string, readonly with: string, readonly kind: 'command' | 'screen' | 'service', readonly args: readonly string[], readonly env: Readonly<Record<string, string>>, readonly files: readonly string[] }
  /** The largest values a manifest may hold, of the Orivon this SDK knows (LIMITS of the contracts). */
  readonly limits: Readonly<Record<string, number>>
  /** The project's own JavaScript and TypeScript: nothing of node_modules, the state folder, the output, or hidden folders. Read once, kept. */
  sources (): readonly PluginSource[]
}

export interface PluginSource {
  /** From `dir`, with `/`. */
  readonly path: string
  readonly text: string
  /** Each module the text loads by a written name. `file`: the project's own file it leads to, from `dir`, where it does. */
  readonly loads: readonly { readonly specifier: string, readonly line: number, readonly file?: string }[]
}

export interface PluginFinding { readonly level: 'problem' | 'warning' | 'hint', readonly file: string, readonly what: string }

export interface PluginSetup {
  /** By the name code imports: the absolute file of a JavaScript module that takes its place in the page, main, preload and processes. */
  readonly imports?: Readonly<Record<string, string | Replacement>>
  /**
   * By the name of a Node module (`child_process`), the absolute file of a module that stands in front of it: the app's imports
   * of the name, and of `node:<name>`, load the plugin's module, whose own import of the name loads the module behind.
   */
  readonly wraps?: Readonly<Record<string, string>>
  /** Native add-on packages whose binding throws when it is called and not when it is required. */
  readonly deferAddons?: readonly string[]
  /** By the name `server.with` gives: the absolute file of a module whose default export starts the server in the page (`ServerStart`). Answered only where `app.server` is there. */
  readonly servers?: Readonly<Record<string, string>>
  /** By the name `terminal.with` gives: the absolute file of a module whose default export starts the program in a terminal (`TerminalStart`). Answered only where `app.terminal` is there. */
  readonly terminals?: Readonly<Record<string, string>>
  /** Added to the served manifest under what orivon.json writes, which wins. Every value added is printed. */
  readonly manifest?: { readonly crossOriginIsolated?: true, readonly capabilities?: Readonly<Record<string, unknown>> }
  /** Files of the project, from `dir`, that the running app may name with `require.resolve` though the site does not hold them. */
  readonly sources?: readonly string[]
  readonly findings?: readonly PluginFinding[]
  /** The slow part, for `start` and `build` only. Nothing of the site is written unless every plugin's succeeds. */
  build? (): Promise<PluginBuild>
}

/** `since`: only where the version of the package installed for the importing file has this major version or a later one. */
export interface Replacement { readonly file: string, readonly since?: number }

export interface PluginBuild {
  /**
   * By path below the plugin's folder: the bytes, or the absolute path of a file to copy. A `.wasm` program that an older
   * orivon-shim rewrote ahead (`wasix-runnable.mjs`) is rewritten once more, for what the host has learnt since: its new SHA-256
   * (lower-case hexadecimal) then takes the old one's place in the other files, in `scratch` and in `early`, and the `SOURCE.txt`
   * in the program's own folder, or its `THIRD-PARTY-NOTICES`, says so at its end. It stays as it is where the package's or the
   * site's `SOURCE.txt` names its SHA-256, where a script or a page of the package has that written in it, where it is told in
   * pieces (`"sums"`), and where a file that would change is itself told by its SHA-256.
   */
  readonly files?: Readonly<Record<string, string | Uint8Array>>
  /** The program the app starts first, started while the page still loads. Its values are what the app's `spawn` of it will say. */
  readonly early?: EarlyProgram
  readonly findings?: readonly PluginFinding[]
}

export interface EarlyProgram {
  /** From the site's root: `/orivon-plugins/<package>/tool.wasm`. */
  readonly command: string
  readonly argv0: string
  /** The arguments known before the app asks: the first is the file the program is to run. The app's own come after them. */
  readonly args: readonly string[]
  readonly env: Readonly<Record<string, string>>
  readonly cwd: string
  /** The descriptors past stderr that are pipes. */
  readonly pipes: readonly number[]
  readonly sha256: string
  readonly files: readonly ProgramFile[]
}

/** `path`: absolute, as the app has it, below `/orivon/app`. `url`: from the site's root. `sha256`: hex, lower case. */
export interface ProgramFile { readonly path: string, readonly url: string, readonly sha256: string }

/** What the module of `servers` is handed. It is the default export: `(options: ServerStart) => RunningServer`. */
export interface ServerStart {
  readonly run: string
  readonly args: readonly string[]
  readonly env: Readonly<Record<string, string>>
  /** `server.files`, each file by itself: `path` absolute as the server has it, `url` from the site's root, `sha256` hex. */
  readonly files: readonly ProgramFile[]
}

export interface RunningServer {
  onOutput (heard: (stream: 'stdout' | 'stderr', text: string) => void): void
  /** Once. `reason`: why it could not start, in words, where it never ran. */
  onExit (heard: (code: number | null, signal: string | null, reason?: string) => void): void
  stop (): void
}

/** What the module of `terminals` is handed: a server's start, and the size of the terminal. It is the default export: `(options: TerminalStart) => RunningTerminal`. */
export interface TerminalStart extends ServerStart { readonly terminal: { readonly columns: number, readonly rows: number } }

/** All the program writes comes as `stdout`, as a terminal shows it. */
export interface RunningTerminal extends RunningServer {
  /** What the person types or pastes, as a terminal sends it. */
  write (text: string): void
  resize (columns: number, rows: number): void
  /** Holds what the program writes until `resume`. */
  pause (): void
  resume (): void
  /** `SIGTERM` where no signal is given. */
  stop (signal?: string): void
}

/** A question `init` puts for a plugin: `key` is also the flag that answers it. `check` says what is wrong with an answer. */
export interface InitQuestion {
  key: string
  label: string
  fallback: string
  check?: (value: string) => string | undefined
}

export interface InitApp {
  dir: string
  /** The files of the folder, those one folder down too, written with `/`. */
  files: readonly string[]
  /** The flags of the command line, by name. */
  flags: Readonly<Record<string, string>>
  /** False where nothing is asked, as with `--yes`. */
  interactive: boolean
  /** The answer to a question, or undefined once it was refused and said: stop then. */
  ask: (question: InitQuestion) => Promise<string | undefined>
  say: (line: string) => void
}

export interface InitAnswer {
  /** Merged into the project's package.json; a member it already has keeps its value. */
  package?: Record<string, unknown>
  lines?: string[]
  findings?: { level: 'problem' | 'warning' | 'hint', file: string, what: string }[]
}

/** The default export of the module a plugin's package.json names as `orivon.init`. */
export interface InitPlugin {
  api: 1
  /** The flags its questions take. */
  flags?: readonly string[]
  /** Whether this folder is one it starts. */
  claims?: (folder: { dir: string, files: readonly string[] }) => boolean
  init: (app: InitApp) => Promise<InitAnswer> | InitAnswer
}
