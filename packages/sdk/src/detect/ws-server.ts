// `ws` gives a browser a build with no server in it, so `new WebSocketServer()` in a page fails. A file that asks `ws` for its
// server half gets the package's Node build, whose server listens by the shim's `http`; a file that only connects keeps the
// build a browser takes, which is the browser's own WebSocket. Read here: which half a file asks for, and the Node build's file.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { packageResolver } from './packages.ts'

/** What only the Node build of `ws` has. */
const HALF = '(?:WebSocketServer|Server|createWebSocketStream)'
const NAMED = new RegExp(`(?:import|export)\\s*(?:[\\w$]+\\s*,\\s*)?\\{[^}]*\\b${HALF}\\b[^}]*\\}\\s*from\\s*['"]ws['"]`)
const TAKEN = new RegExp(`\\{[^}]*\\b${HALF}\\b[^}]*\\}\\s*=\\s*(?:await\\s+import|require)\\s*\\(\\s*['"]ws['"]\\s*\\)`)
const READ = new RegExp(`(?:require|import)\\s*\\(\\s*['"]ws['"]\\s*\\)\\s*\\)?\\s*\\.\\s*${HALF}\\b`)
const BOUND = [/import\s+(?:\*\s*as\s+)?([\w$]+)\s*(?:,\s*\{[^}]*\})?\s*from\s*['"]ws['"]/g, /(?<![\w$])([\w$]+)\s*=\s*(?:__toESM\s*\(\s*)?(?:await\s+import|require)\s*\(\s*['"]ws['"]\s*\)/g]

/** Whether `code` asks `ws` for its server or its stream: by name, or as a member of what it bound the package to. */
export function asksServerHalf (code: string): boolean {
  if (!/['"]ws['"]/.test(code)) return false
  if (NAMED.test(code) || TAKEN.test(code) || READ.test(code)) return true
  return BOUND.some((pattern) => [...code.matchAll(pattern)].some((found) => new RegExp(`(?<![\\w$.])${(found[1] as string).replaceAll('$', '\\$')}\\s*\\.\\s*${HALF}\\b`).test(code)))
}

const textOf = (file: string): string => {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

/** The folder `ws` is installed in, as Node looks for it from the file `from`. */
function installedBy (from: string): string | undefined {
  for (let folder = dirname(from); ; folder = dirname(folder)) {
    const candidate = join(folder, 'node_modules', 'ws')
    if (existsSync(join(candidate, 'package.json'))) return candidate
    if (dirname(folder) === folder) return undefined
  }
}

/**
 * The file `ws` stands for when `importer` asks for its server half, by `require` or by `import`; undefined for an importer
 * that does not, that cannot be read, or that has no `ws` installed. `asked` says the server half is wanted without reading it.
 */
export function wsServerFile (specifier: string, importer: string, required = false, asked = false): string | undefined {
  if (specifier !== 'ws') return undefined
  // A `browser` field that gives `ws` a file of the importer's own is the package's choice.
  if (!asked && packageResolver().swapsName(specifier, importer)) return undefined
  const folder = asked || asksServerHalf(textOf(importer)) ? installedBy(importer) : undefined
  if (folder === undefined) return undefined
  const wrapper = join(folder, 'wrapper.mjs')
  return !required && existsSync(wrapper) ? wrapper : join(folder, 'index.js')
}
