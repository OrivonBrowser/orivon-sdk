// What the Vite plugin answers a Node built-in and `electron` with in a project that is a Web3site and a desktop app from one
// build of its page: `orivon({ desktop: true })`, which `init --desktop` writes in the project's `vite.desktop.config`. Each such
// module becomes a small module that asks for the real one when the page runs. On the desktop the page's own `require` answers,
// which Electron gives a window with Node integration; in Orivon the shim's runtime answers, which the boot of an Electron app
// loads before the page. The names a module exports are read from the two tables the shim ships, so
// `import { readFile } from 'node:fs/promises'` builds as it is written, and each name is a call marked pure, which a bundler
// drops when the page never uses it. On the desktop a page reaches what Electron keeps for the main process (`dialog`,
// `clipboard`) through `@electron/remote`, asked for only when `electron` itself has no such member.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isFields } from '../findings.ts'
import { exportTarget } from './package-exports.ts'
import type { ShimModules } from './shim-modules.ts'

/** The id of the module the others import, and what every other id of this file starts with: no file is named so. */
const SHARED = '\0orivon-desktop'
const PREFIX = `${SHARED}:`
/** Where the shim's package says what each Node module exports, as the package exports it, and what `electron` does, in its folder. */
const NODE_NAMES = './node-builtin-exports.generated.json'
const ELECTRON_NAMES = 'src/shim-electron/generated/electron-exports.json'
const REMOTE = '@electron/remote'
const ELECTRON = /^electron(?:\/(?:main|renderer|common|utility))?$/
const REMOTE_PAGE = /^@electron\/remote(?:\/renderer)?$/
const NAME = /^[A-Za-z_$][\w$]*$/
/** The words no `export const` can be named, though a module may hold a member of that name. */
const RESERVED = new Set('await break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield'.split(' '))

/**
 * The module every other one imports. `load` asks the runtime of the shim when the page has one and the page's own `require`
 * otherwise; `member` reads one name of a module; `reach` reads one of `electron`, from `@electron/remote` when `electron` has
 * none; `whole` is `electron` as one object, each name read when it is asked for.
 */
const SHARED_TEXT = `export const load = (name) => (globalThis.__orivonElectron?.runtime ?? globalThis).require(name)
export const member = (from, name) => from[name]
let remote
export const reach = (from, name) => (from[name] !== undefined ? from[name] : (remote ??= load(${JSON.stringify(REMOTE)}))[name])
export const whole = (from, names) => Object.defineProperties({}, Object.fromEntries(names.map((name) => [name, { enumerable: true, get: () => reach(from, name) }])))
`

export interface DesktopModules {
  /** The id of the module that stands for `source`: for a name the shim has a module for, and for an id of this file; undefined for any other. */
  idOf (source: string): string | undefined
  /** The text of the module `id` names; undefined for an id that is not of this file. */
  textOf (id: string): string | undefined
}

function jsonOf (file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}

const namesIn = (list: unknown): string[] => (Array.isArray(list) ? list.filter((name): name is string => typeof name === 'string') : [])
/** The names a module can export by name, each once, in order. */
const exportable = (names: readonly string[]): string[] => [...new Set(names)].filter((name) => NAME.test(name) && !RESERVED.has(name)).sort()

/** What each Node module of the shim at `root` exports, by its name without `node:`. */
function nodeNames (root: string): Map<string, string[]> {
  const own = jsonOf(join(root, 'package.json'))
  const file = exportTarget(isFields(own) ? own['exports'] : undefined, NODE_NAMES, [])
  const table = file === undefined ? undefined : jsonOf(join(root, file))
  const modules = isFields(table) && isFields(table['modules']) ? table['modules'] : {}
  return new Map(Object.entries(modules).map(([name, lists]) => [name, isFields(lists) ? exportable([...namesIn(lists['functions']), ...namesIn(lists['data'])]) : []]))
}

/** What `electron` exports, in the Electron the shim at `root` follows. */
function electronNames (root: string): string[] {
  const table = jsonOf(join(root, ELECTRON_NAMES))
  const rows = isFields(table) && Array.isArray(table['exports']) ? table['exports'] : []
  return exportable(rows.map((row: unknown) => (isFields(row) && typeof row['name'] === 'string' ? row['name'] : '')))
}

/** The module that stands for `specifier`: the real one asked for by the name the code wrote, and each of `names` from it. */
function moduleText (specifier: string, names: readonly string[], reached: boolean): string {
  const read = reached ? 'reach' : 'member'
  return [
    `import { load, ${read}${reached ? ', whole' : ''} } from ${JSON.stringify(SHARED)}`,
    `const own = /* @__PURE__ */ load(${JSON.stringify(specifier)})`,
    reached ? `export default /* @__PURE__ */ whole(own, ${JSON.stringify(names)})` : 'export default own',
    ...names.map((name) => `export const ${name} = /* @__PURE__ */ ${read}(own, ${JSON.stringify(name)})`),
    ''
  ].join('\n')
}

/** The modules a page built for both places imports in place of the shim's, over the shim `modules` reads. */
export function desktopModules (modules: ShimModules): DesktopModules {
  const node = nodeNames(modules.root)
  const electron = electronNames(modules.root)
  const mapped = new Set(modules.specifiers)
  return {
    idOf: (source) => (source === SHARED || source.startsWith(PREFIX) ? source : mapped.has(source) ? `${PREFIX}${source}` : undefined),
    textOf (id) {
      if (id === SHARED) return SHARED_TEXT
      if (!id.startsWith(PREFIX)) return undefined
      const specifier = id.slice(PREFIX.length)
      if (ELECTRON.test(specifier)) return moduleText(specifier, electron, true)
      return moduleText(specifier, REMOTE_PAGE.test(specifier) ? electron : node.get(specifier.replace(/^node:/, '')) ?? [], false)
    }
  }
}
