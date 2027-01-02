// A native addon asked for through a loader package: `bindings` and `node-gyp-build` find the addon's file by a path they work
// out when the app runs, which no bundler follows, so the shim's plugin, which stands in for a `.node` file a package names,
// never sees one. Where a bundle holds such a loader, it is bundled again with the loader resolved to a module of the SDK that
// throws when it is asked for an addon, as the loader itself does where it finds none: a package that has another way takes it,
// and one that has none stops at the line that needs the addon. A file whose load would stop the app as it starts
// (`addon-fatal.ts`) is given a stub instead, which throws only when it is used. Each file that asks a loader is said, with its line.
//
// An addon with a package of JavaScript that its own users give a browser in its place (`IN_JAVASCRIPT`) is answered by that package
// where the app has it installed, in a part that runs as Node, where no bundler asks for it. A module a plugin gives for the addon
// comes first, for the addon is then in no bundle; so does an alias of the app's own.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, sep } from 'node:path'
import { loadsIn } from '../detect/loads.ts'
import { warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Project } from '../project.ts'
import * as words from '../words.ts'

/** The packages that load a native addon by a path they work out. */
export const LOADERS = ['bindings', 'node-gyp-build', 'node-gyp-build-optional-packages']
/** Where the module that stands in for them is written, under the project's working folder. */
const LOADER_FILE = 'electron/addon-loader.cjs'
const STUB_FOLDER = 'electron/addon-stubs'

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

/**
 * The module a file is given whose load of an addon would stop the app as it starts: what it asks for is a function with
 * members and a `prototype`, each made once, so what is only read or extended loads as it does beside the addon; a call or a
 * `new` throws as the loader does. `then` and `toJSON` are absent, and `INIT_ERROR` is unset as after an addon that loaded.
 */
const stubText = (of: string): string => [
  "'use strict'",
  '// Written by the Orivon SDK in place of a package that loads a native addon: a bundle holds none.',
  'const ABSENT = new Set(["then", "toJSON", "__esModule", "INIT_ERROR"])',
  'const made = new Map()',
  'let said = false',
  'function stub (fail) {',
  '  const members = new Map()',
  '  return new Proxy(function () {}, {',
  '    get (target, key, receiver) {',
  "      if (typeof key === 'symbol' || key in target) return Reflect.get(target, key, receiver)",
  '      if (ABSENT.has(key)) return undefined',
  '      if (!members.has(key)) members.set(key, stub(fail))',
  '      return members.get(key)',
  '    },',
  '    apply: fail,',
  '    construct: fail',
  '  })',
  '}',
  'function load (asked) {',
  "  const named = typeof asked === 'object' && asked !== null ? asked.bindings : asked",
  '  if (!made.has(named)) {',
  '    made.set(named, stub(() => {',
  `      const error = new Error(${JSON.stringify(`${words.electronAddonAsked}: ${of}: `)} + String(named))`,
  "      error.code = 'MODULE_NOT_FOUND'",
  '      if (!said) console.warn(error.message)',
  '      said = true',
  '      throw error',
  '    }))',
  '  }',
  '  return made.get(named)',
  '}',
  '// Where an addon is asked for by its path alone there is none to answer.',
  'load.path = load.resolve = (asked) => {',
  `  throw Object.assign(new Error(${JSON.stringify(`${words.electronAddonAsked}: ${of}: `)} + String(asked)), { code: 'MODULE_NOT_FOUND' })`,
  '}',
  'module.exports = load',
  ''
].join('\n')

/** The package a file of `node_modules` is of, and else the file by its path in the project. */
function packageOf (root: string, file: string): string {
  const inside = file.split(sep).join('/').split('/node_modules/').slice(1).at(-1)?.split('/')
  return inside === undefined ? relative(root, file).split(sep).join('/') : inside.slice(0, inside[0]?.startsWith('@') === true ? 2 : 1).join('/')
}

function written (file: string, text: string): string {
  if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, text)
  }
  return file
}

/** Each of `files` to the stub written for its package. */
export function stubModules (project: Project, root: string, files: readonly string[]): Record<string, string> {
  return Object.fromEntries(files.map((file) => {
    const of = packageOf(root, file)
    return [file, written(join(project.stateDir, STUB_FOLDER, `${of.replace(/[^\w.-]+/g, '+')}.cjs`), stubText(of))]
  }))
}

/** The loaders among `inputs`, the files a bundle was made from: each by the folder of `node_modules` its package is. */
export function loadersIn (inputs: readonly string[]): string[] {
  return LOADERS.filter((loader) => inputs.some((file) => file.split(sep).join('/').includes(`/node_modules/${loader}/`)))
}

/** Each addon to the package that answers in its place, as the `browser` field of `sodium-universal` has it. */
const IN_JAVASCRIPT: Readonly<Record<string, string>> = { 'sodium-native': 'sodium-javascript' }

/** The file of `inputs` that is the package `name`'s own, if the bundle holds one. */
const heldFile = (inputs: readonly string[], name: string): string | undefined => inputs.find((file) => file.split(sep).join('/').includes(`/node_modules/${name}/`))

/** Each addon `inputs` hold that has such a package installed, from the app in `dir` or beside the addon itself, to the folder of that package. */
export function inJavaScript (inputs: readonly string[], dir: string): Record<string, string> {
  const found: Record<string, string> = {}
  for (const [addon, package_] of Object.entries(IN_JAVASCRIPT)) {
    const held = heldFile(inputs, addon)
    if (held === undefined) continue
    for (const from of [join(dir, 'package.json'), held]) {
      try {
        found[addon] = dirname(createRequire(from).resolve(`${package_}/package.json`))
        break
      } catch {
        // Not installed there: the addon stays what it is, a module that throws.
      }
    }
  }
  return found
}

/** Each of `loaders` to the module that stands in for it, which is written when it is not there. Nothing for no loader. */
export function loaderAliases (project: Project, loaders: readonly string[]): Record<string, string> {
  if (loaders.length === 0) return {}
  const file = written(join(project.stateDir, LOADER_FILE), loaderText())
  return Object.fromEntries(loaders.map((loader) => [loader, file]))
}

/** A warning for each line of `inputs` that asks one of `loaders`, or an addon of `answered`, by file and line; `root` is the project's folder as the inputs name it. */
export function loaderFindings (root: string, inputs: readonly string[], loaders: readonly string[], answered: Readonly<Record<string, string>> = {}, stubbed: readonly string[] = []): Finding[] {
  const asked = new Map<string, string>([
    ...loaders.map((loader) => [loader, words.electronAddonLoader(loader)] as const),
    ...Object.keys(answered).map((addon) => [addon, words.electronAddonInJavaScript(addon, IN_JAVASCRIPT[addon] ?? '')] as const)
  ])
  if (asked.size === 0) return []
  const found: Finding[] = []
  for (const file of [...inputs].sort()) {
    let text: string
    try {
      text = readFileSync(file, 'utf8')
    } catch {
      continue
    }
    if (![...asked.keys()].some((name) => text.includes(name))) continue
    for (const load of loadsIn(text)) {
      const what = stubbed.includes(file) && loaders.includes(load.specifier) ? words.electronAddonStubbed(load.specifier) : asked.get(load.specifier)
      if (what !== undefined) found.push(warning(`${relative(root, file).split(sep).join('/')}:${String(load.line)}`, what))
    }
  }
  return found
}
