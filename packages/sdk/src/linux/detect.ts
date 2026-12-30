// Whether a folder is a Linux program `init` can start: a C or C++ build system, or one WebAssembly program built for WASIX.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isFields } from '../findings.ts'
import type { Fields } from '../findings.ts'
import { detect } from '../framework-detect.ts'
import { linuxToolNow } from './parts.ts'
import type { System } from './parts.ts'
import { wasmKind } from './wasm.ts'

export type Found =
  | { kind: 'build', system: System }
  | { kind: 'program', program: string }
  | { kind: 'wasi', program: string }

/** A file at the root that means the folder is built by another language's tools. */
const OTHER_TOOLS = ['Cargo.toml', 'go.mod', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts', 'binding.gyp']
const BUILD_FILES = ['meson.build', 'CMakeLists.txt', 'configure', 'configure.ac', 'configure.in', 'autogen.sh', 'Makefile', 'makefile', 'GNUmakefile']
/** A web framework named by package.json or a config file, which makes the folder a site of its own. */
function namesFramework (files: readonly string[], pkg: Fields): boolean {
  const found = detect(files, pkg)
  return found !== 'unknown' && found.id !== 'plain'
}

function electron (pkg: Fields): boolean {
  return ['dependencies', 'devDependencies'].some((list) => isFields(pkg[list]) && Object.hasOwn(pkg[list] as Fields, 'electron'))
}

/**
 * A folder with a page at its root, or in a site folder, is a site already, whatever program's files lie beside it (an
 * Emscripten project, a page that starts its own program): it is a Linux program only where the developer says so (`asked`).
 * Beside a C or C++ build file, `docs/` holds the program's documentation and is no site folder.
 */
const holdsPages = (files: readonly string[], pkg: Fields, builds: boolean): boolean =>
  files.includes('index.html') || detect(builds ? files.filter((name) => !name.startsWith('docs/')) : files, pkg) !== 'unknown'

/**
 * A C or C++ source of a folder that holds nothing else a site is made of: the program's build file is elsewhere (a folder
 * down), or there is none. The first such source, for saying so instead of writing a web project over it.
 */
export function looseSources (files: readonly string[]): string | undefined {
  if (files.includes('package.json') || files.some((name) => name.endsWith('.html')) || BUILD_FILES.some((name) => files.includes(name))) return undefined
  return files.find((name) => /\.(c|cc|cpp|cxx)$/.test(name) && name.split('/').length <= 3)
}

export function detectLinux (root: string, files: readonly string[], pkg: Fields, asked = false): Found | undefined {
  if (electron(pkg) || pkg['gypfile'] === true || namesFramework(files, pkg) || OTHER_TOOLS.some((name) => files.includes(name))) return undefined
  const builds = BUILD_FILES.some((name) => files.includes(name)) || files.some((name) => !name.includes('/') && name.endsWith('.pro'))
  if (!asked && holdsPages(files, pkg, builds)) return undefined
  if (builds) {
    const system = linuxToolNow().systemOf(root)
    if (system === undefined) return undefined
    return { kind: 'build', system }
  }
  const modules = files.filter((name) => !name.includes('/') && name.endsWith('.wasm'))
  if (modules.length !== 1) return undefined
  const program = modules[0] as string
  let kind
  try {
    kind = wasmKind(readFileSync(join(root, program)))
  } catch {
    return undefined
  }
  return kind === 'wasix' ? { kind: 'program', program } : kind === 'wasi' ? { kind: 'wasi', program } : undefined
}
