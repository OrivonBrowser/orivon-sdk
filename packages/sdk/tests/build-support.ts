// What the specs of `build` share: the committed project that is built, a project whose output was written by hand, and
// the digests of a folder as `build.json` records them.
import { createHash } from 'node:crypto'
import { cpSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { run, temporary } from './bundle-support.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { FIXTURES } from './support.ts'

/**
 * The environment a command that starts `node` runs in: nothing but the folder of this Node, and on Windows the shell the command runs
 * in, which is found by ComSpec there and is not on that PATH.
 */
const passed = (name: string): Record<string, string> => (process.env[name] === undefined ? {} : { [name]: process.env[name] as string })
export const ENV = { PATH: dirname(process.execPath), ...passed('ComSpec'), ...passed('ORIVON_SHIM_ROOT') }
export const BUILT = `${FIXTURES}built`
/** The committed project of three pages: one at the root, one in a folder two deep, one under `<base href="/">`. Its project file says nothing of the gate, which is the page. */
export const PAGES = `${FIXTURES}built-pages`

const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex')

/** The committed project in a folder of its own: `node make-site.mjs` makes its site in `build/`. */
export function builtCopy (): string {
  const root = temporary()
  cpSync(BUILT, root, { recursive: true })
  return root
}

/** The committed project of three pages in a folder of its own, its project file naming `gate` as given (left out when it is `undefined`). */
export function pagesCopy (gate?: unknown): string {
  const root = temporary()
  cpSync(PAGES, root, { recursive: true })
  if (gate !== undefined) projectFile(root, { gate })
  return root
}

/** The manifest keys of a committed project's `orivon.json` with `more` laid over them, as the text of an `orivon.json`: what a spec writes to set the SDK keys itself. */
export function projectText (more: Record<string, unknown>, from: string = BUILT): string {
  const { $schema: _schema, build: _build, gate: _gate, ...manifest } = JSON.parse(readFileSync(join(from, 'orivon.json'), 'utf8')) as Record<string, unknown>
  return `${JSON.stringify({ ...manifest, ...more }, null, 2)}\n`
}

/** The project file of the committed project at `root` with `more` laid over it: its build, its manifest keys, anything a spec adds. */
export function projectFile (root: string, more: Record<string, unknown>): void {
  const file = JSON.parse(readFileSync(join(root, 'orivon.json'), 'utf8')) as Record<string, unknown>
  writeFileSync(join(root, 'orivon.json'), `${JSON.stringify({ ...file, ...more }, null, 2)}\n`)
}

/** The project of three pages, built once with `gate` as given, and the lines the build printed. */
export async function pagesBuilt (gate?: unknown): Promise<{ root: string, out: string[], code: number }> {
  const root = pagesCopy(gate)
  const ran = await run(root, ENV, 'build')
  return { root, out: ran.out, code: ran.code }
}

/** The committed project, built once, and the lines the build printed. */
export async function built (): Promise<{ root: string, out: string[] }> {
  const root = builtCopy()
  const ran = await run(root, ENV, 'build')
  if (ran.code !== 0) throw new Error(`the committed project did not build: ${ran.out.join(' | ')}`)
  return { root, out: ran.out }
}

/** A project of the committed one's kind whose `build/` was written by hand, for `build --no-run`, with `files` beside `orivon.json`. */
export function handBuilt (output: Readonly<Record<string, string | Buffer>>, files: Readonly<Record<string, string | Buffer>> = {}): string {
  const root = builtCopy()
  writeFiles(join(root, 'build'), output)
  writeFiles(root, files)
  return root
}

/** Every file under `root` as a path with `/` from `root`, sorted. */
export function treeOf (root: string, folder = ''): string[] {
  return readdirSync(join(root, folder)).sort().flatMap((name) => {
    const path = folder === '' ? name : `${folder}/${name}`
    return statSync(join(root, path)).isDirectory() ? treeOf(root, path) : [path]
  })
}

/** Every file under `root` with its bytes as text, so two states of a folder compare equal or show the file that differs. */
export function snapshotOf (root: string): Record<string, string> {
  return Object.fromEntries(treeOf(root).map((path) => [path, readFileSync(join(root, path), 'utf8')]))
}

/** The digest `build.json` holds for the bytes of a file: `sha256:` and 64 hex digits. */
export const digestOf = (data: string | Buffer): string => `sha256:${sha256(data)}`

/** The digest `build.json` holds for the folder at `root`: each file's path and the hex hash of its content, one per line, sorted by path. */
export function folderDigest (root: string): string {
  return digestOf(treeOf(root).sort().map((path) => `${path}\0${sha256(readFileSync(join(root, path)))}\n`).join(''))
}
