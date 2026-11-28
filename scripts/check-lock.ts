// `npm ci` installs from package-lock.json and refuses a lock that does not hold what its own entries list:
// "Missing: <name>@<version> from lock file". An optional package of another system, such as a WebAssembly build of
// a bundler, is listed with the packages it needs, and npm 10.9 and later demand those entries too; npm 11.6.1 and
// 11.6.2 write the lock without them, and a developer on either installs fine and commits a lock CI cannot use.
// This reads the lock and nothing else: for every entry, every name it lists must be held by an entry, found where
// Node looks for it.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isInvokedDirectly, report, rootFromArgv } from './lib.ts'
import type { Problem } from './lib.ts'

const LOCK_FILE = 'package-lock.json'

type Kind = 'dependencies' | 'optionalDependencies' | 'peerDependencies' | 'devDependencies'

const KIND_WORDS: Readonly<Record<Kind, string>> = {
  dependencies: 'dependency',
  optionalDependencies: 'optional dependency',
  peerDependencies: 'peer dependency',
  devDependencies: 'development dependency'
}

export interface Missing {
  /** The key of the entry that lists the name: its path, `''` for the root. */
  entry: string
  name: string
  kind: Kind
  range: string
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The folder an entry's `node_modules` lookup moves to next: the package that holds it, or the root. */
function parentOf (path: string): string | undefined {
  if (path === '') return undefined
  const at = path.lastIndexOf('/node_modules/')
  return at === -1 ? '' : path.slice(0, at)
}

/** Whether Node, asked from the entry at `from` for `name`, finds an entry of the lock. */
function resolves (packages: Readonly<Record<string, unknown>>, from: string, name: string): boolean {
  for (let folder: string | undefined = from; folder !== undefined; folder = parentOf(folder)) {
    if (Object.hasOwn(packages, `${folder === '' ? '' : `${folder}/`}node_modules/${name}`)) return true
  }
  return false
}

/** An entry outside `node_modules` is the root or a workspace: the only entries a lock gives their development dependencies. */
const isSource = (entry: string): boolean => !entry.startsWith('node_modules/') && !entry.includes('/node_modules/')

/**
 * Each name an entry lists that no entry of the lock answers, in the lock's order. A peer marked optional in
 * `peerDependenciesMeta` may be absent. An entry npm skips on this system (optional, or only for development) lists
 * what it needs all the same, so none is exempt.
 */
export function missingFromLock (packages: Readonly<Record<string, unknown>>): Missing[] {
  const found: Missing[] = []
  for (const [entry, value] of Object.entries(packages)) {
    if (!isObject(value)) continue
    const optionalPeers = isObject(value.peerDependenciesMeta) ? value.peerDependenciesMeta : {}
    const kinds: Kind[] = ['dependencies', 'optionalDependencies', 'peerDependencies']
    if (isSource(entry)) kinds.push('devDependencies')
    for (const kind of kinds) {
      const listed = value[kind]
      if (!isObject(listed)) continue
      for (const [name, range] of Object.entries(listed)) {
        const meta = optionalPeers[name]
        if (kind === 'peerDependencies' && isObject(meta) && meta.optional === true) continue
        if (!resolves(packages, entry, name)) found.push({ entry, name, kind, range: typeof range === 'string' ? range : String(range) })
      }
    }
  }
  return found
}

function lineOf (text: string, entry: string): number | undefined {
  const at = text.indexOf(`\n    ${JSON.stringify(entry)}: {`)
  return at === -1 ? undefined : text.slice(0, at + 1).split('\n').length
}

const REWRITE = 'write the lock again with `npm install --package-lock-only` under npm 11.19 or newer (npm 11.6.1 and 11.6.2 leave such entries out), never by hand'

/** The problems of a lock's text. */
export function checkLockText (text: string): Problem[] {
  let lock: unknown
  try {
    lock = JSON.parse(text)
  } catch {
    return [{ file: LOCK_FILE, what: 'is not valid JSON' }]
  }
  const packages = isObject(lock) ? lock.packages : undefined
  if (!isObject(packages) || Object.keys(packages).length === 0) {
    return [{ file: LOCK_FILE, what: 'has no "packages" map (npm 7 and later write one): there is nothing to check, which is not a pass' }]
  }
  return missingFromLock(packages).map((missing): Problem => {
    const where = missing.entry === '' ? 'the root' : JSON.stringify(missing.entry)
    const what = `${where} lists the ${KIND_WORDS[missing.kind]} ${JSON.stringify(missing.name)} (${missing.range}), which no entry of the lock holds, so \`npm ci\` refuses the lock: ${REWRITE}`
    const line = lineOf(text, missing.entry)
    return line === undefined ? { file: LOCK_FILE, what } : { file: LOCK_FILE, line, what }
  })
}

export async function checkLock (root: string): Promise<Problem[]> {
  const text = await readFile(join(root, LOCK_FILE), 'utf8').catch(() => undefined)
  if (text === undefined) return [{ file: LOCK_FILE, what: 'is missing: npm ci installs from it' }]
  return checkLockText(text)
}

if (isInvokedDirectly(import.meta.url)) report('check:lock', await checkLock(rootFromArgv()))
