// Linux programs: the `linux` block, building one, `init` and `linux`.
import { list, shown } from './shared.ts'

export const linuxShape = (at: string, wanted: string, got: unknown): string => `${at} must be ${wanted}, got ${shown(got)}`
export const linuxUnknown = (at: string, key: string, keys: readonly string[]): string => `${at} has no key ${shown(key)}; it takes ${list(keys, 'none')}`
export const linuxWithOthers = (key: string): string => `a project with "linux" has no "${key}": its program is what runs`
export const linuxOnWindows = 'Building a Linux program on Windows needs WSL: run the same command there (a program already built, named by "linux.program" with "build": false, serves from Windows)'
export const linuxOnMac = 'On macOS the program is built with the macOS compiler kit; "linux native" needs a Linux computer'
export const linuxNoProgram = (path: string): string => `the build left no program at ${path}: name the file it writes with "linux.program", or the program to take with "linux.build.program"`
export const linuxKeptProgram = 'the build failed: the site of the last build stays up, and the next save builds again'
export const linuxRebuilt = 'the program is built again: the page reloads where its pages are the SDK\'s to serve, and else reload it'
export const linuxSourceWatchFailed = (why: string): string => `cannot watch the sources (${why}): run start again after an edit`

export const linuxFound = (system: string | undefined, sets: readonly string[]): string =>
  `Linux program found${system === undefined ? ' (a WebAssembly program)' : ` (${[system, ...sets].join(', ')})`}`
export const linuxOlder = (name: string): string => `This project asks for ${name}, which no set of libraries holds (the sets have ${name === 'Qt 5' ? 'Qt 6' : 'GTK 3 and GTK 4'}): port it first, or the build stops`
export const linuxLooseSources = 'C or C++ sources, and no meson.build, CMakeLists.txt, configure, .pro file or Makefile here to build them with: run init in the folder that holds one, or write one first'
export const linuxWrote = (files: readonly string[]): string => `wrote ${files.join(' and ')}`
export const linuxNext = (manager: string): string[] => ['Next:', `  ${manager} start`]
export const linuxNotWasix = (file: string): string => `${file} is a WebAssembly module for plain WASI, which cannot open a window: compile the source with Orivon's C library (orivon-cc)`
export const linuxFlag = (flag: string): string => `--${flag} answers no question of init in a Linux program's folder, which takes --libs <set,set>, --program <name> and --files <folder>`
export const linuxUnknownSet = (name: string, known: readonly string[]): string => `there is no set of libraries ${shown(name)}: ${list(known, 'none')}`
export const linuxFilesMissing = (path: string): string => `${shown(path)} is not a folder of this project`
export const linuxNoCommand = (name: string | undefined, known: readonly string[]): string => `linux ${name === undefined ? 'needs a subcommand' : `has no subcommand ${shown(name)}`}: ${list(known, 'none')}`
export const linuxSet = (name: string, kinds: readonly string[], added: readonly string[], about: string): string =>
  `${name.padEnd(6)} ${kinds.join(', ').padEnd(9)} ${(added.length > 0 ? `added (${added.join(', ')})` : '-').padEnd(12)}  ${about}`
export const linuxRecorded = (count: number, file: string): string => `${String(count)} files or pieces read at the start, written to ${file}`
export const linuxExport = (key: string, value: string): string => `export ${key}=${value}`
export const linuxNamed = (name: string): string => `linux ${name}`
export const linuxUsage = (usage: string): string => `usage: orivon-sdk linux ${usage}`
