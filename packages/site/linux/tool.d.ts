// The types of `orivon-site/linux/tool.js`: building a Linux program for a page, for Node. It never ends the process:
// every failure is a `LinuxError` whose message is for the person.

/** Called with each line of progress the person should see. */
export type Say = (line: string) => void

export type BuildSystem = 'meson' | 'cmake' | 'qmake' | 'configure' | 'make'
export type Kind = 'fork' | 'eh'

export interface LibrarySet { about: string, kinds: Kind[], needs: string[], data: string[], components: { recipe: string, licence: string, notice: string | undefined }[] }
export declare const SETS: Readonly<Record<string, LibrarySet>>

export declare class LinuxError extends Error {
  constructor (message: string, options?: ErrorOptions)
}

/** What builds the project in `dir`, by its build files; nothing where it has none. */
export declare function systemOf (dir: string): BuildSystem | undefined
/** The sets of libraries the build files of `dir` ask for; `['base']` where they name none. */
export declare function setsOf (dir: string): string[]
/** "Qt 5" or "GTK 2" where the project asks for it and names nothing newer. */
export declare function olderOf (dir: string): string | undefined
/** The kind of build the sets need: 'eh' for C++ with exceptions (Qt), 'fork' else. */
export declare function kindFor (sets: readonly string[]): Kind

export interface BuildOptions {
  libs?: readonly string[]
  kind?: Kind
  /** The program to ship, where the build makes several: its name or its path. */
  program?: string
  /** Given to the project's configure step. */
  configure?: readonly string[]
  env?: NodeJS.ProcessEnv
  say: Say
}

/** `program` and `files` are paths from `dir`; `files` is left out where the program reads none. */
export interface Built { program: string, files?: string }

export declare function buildProgram (dir: string, options: BuildOptions): Promise<Built>

/** The folder of the compiler kit: the one on PATH or `ORIVON_KIT`, else fetched once. */
export declare function ensureKit (options: { say: Say }): Promise<string>
/** The folder of the fonts and data a site or build is given: fetched once. */
export declare function ensureRuntime (options: { say: Say }): Promise<string>
export declare function addLibs (names: readonly string[], options: { kind?: Kind, from?: string, say: Say }): Promise<void>
export declare function listLibs (): { name: string, kinds: Kind[], added: Kind[], about: string }[]
/** The variables that show the compiler and build tools the added libraries, for a build of one's own. */
export declare function environment (kind?: Kind): Promise<Record<string, string>>
/** Spawns pkg-config over the added libraries, its output to this process; answers its exit code. */
export declare function pkgConfig (args: readonly string[], kind?: Kind): Promise<number>
/** Copies what the sets read while running into `folder`, as the program's share/. */
export declare function copyData (sets: readonly string[], folder: string, kind?: Kind): Promise<void>
/** Opens a built and served site in Chromium and writes the files its start reads to orivon-files-ahead.txt. */
export declare function record (address: string, seconds: number): Promise<{ file: string, count: number }>
/** `make linux` in `dir`: the same source for this computer. */
export declare function forThisComputer (dir: string): Promise<void>
