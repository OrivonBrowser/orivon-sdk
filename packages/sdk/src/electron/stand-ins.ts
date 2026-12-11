// A native addon asked for through a loader package: `bindings` and `node-gyp-build` find the addon's file by a path they work
// out when the app runs, which no bundler follows, so the shim's plugin, which stands in for a `.node` file a package names,
// never sees one. Where a bundle holds such a loader, it is bundled again with the loader resolved to a module of the SDK that
// throws when it is asked for an addon, as the loader itself does where it finds none: a package that has another way takes it,
// and one that has none stops at the line that needs the addon. Each file that asks a loader is said, with its line.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { loadsIn } from '../detect/loads.ts'
import { warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Project } from '../project.ts'
import * as words from '../words.ts'

/** The packages that load a native addon by a path they work out. */
const LOADERS = ['bindings', 'node-gyp-build', 'node-gyp-build-optional-packages']
/** Where the module that stands in for them is written, under the project's working folder. */
const LOADER_FILE = 'electron/addon-loader.cjs'

/** The module a loader is resolved to: a function that throws, as a loader does that finds no addon, and its two ways to ask for the path alone. */
const loaderText = (): string => [
  "'use strict'",
  '// Written by the Orivon SDK in place of a package that loads a native addon: a bundle holds none.',
  'function load (asked) {',
  "  const named = typeof asked === 'object' && asked !== null ? asked.bindings : asked",
  `  const error = new Error(${JSON.stringify(`${words.electronAddonAsked}: `)} + String(named))`,
  "  error.code = 'MODULE_NOT_FOUND'",
  '  throw error',
  '}',
  'load.path = load',
  'load.resolve = load',
  'module.exports = load',
  ''
].join('\n')

/** The loaders among `inputs`, the files a bundle was made from: each by the folder of `node_modules` its package is. */
export function loadersIn (inputs: readonly string[]): string[] {
  return LOADERS.filter((loader) => inputs.some((file) => file.split(sep).join('/').includes(`/node_modules/${loader}/`)))
}

/** Each of `loaders` to the module that stands in for it, which is written when it is not there. Nothing for no loader. */
export function loaderAliases (project: Project, loaders: readonly string[]): Record<string, string> {
  if (loaders.length === 0) return {}
  const file = join(project.stateDir, LOADER_FILE)
  const text = loaderText()
  if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, text)
  }
  return Object.fromEntries(loaders.map((loader) => [loader, file]))
}

/** A warning for each line of `inputs` that asks one of `loaders`, by file and line; `root` is the project's folder as the inputs name it. */
export function loaderFindings (root: string, inputs: readonly string[], loaders: readonly string[]): Finding[] {
  if (loaders.length === 0) return []
  const found: Finding[] = []
  for (const file of [...inputs].sort()) {
    let text: string
    try {
      text = readFileSync(file, 'utf8')
    } catch {
      continue
    }
    if (!loaders.some((loader) => text.includes(loader))) continue
    for (const load of loadsIn(text)) {
      if (loaders.includes(load.specifier)) found.push(warning(`${relative(root, file).split(sep).join('/')}:${String(load.line)}`, words.electronAddonLoader(load.specifier)))
    }
  }
  return found
}
