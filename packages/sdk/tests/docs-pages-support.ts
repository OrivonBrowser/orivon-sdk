// What the tests of `docs-pages-*` share. The five pages of the build section are the specification of this SDK: each test
// holds one promise a page makes (a command line, a block, a table row, a sentence about what a command does) to the code.
//
// A row is `holds` when the code keeps the promise today and `fails` when it does not yet. A `fails` row runs as vitest's
// `it.fails`: the run is green while it fails, and red the moment it starts passing, until its mark is changed to `holds`.
// `ORIVON_DOCS_ROWS=live` runs every `fails` row as a plain test, to read why each one fails.
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { createConnection, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, expect, it, vi } from 'vitest'
import type { TestContext } from 'vitest'
import { readPageFrom } from '../../../scripts/docs-page-extract.ts'
import type { Page } from '../../../scripts/docs-page-extract.ts'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { templatePlan } from '../src/commands/init-scaffold.ts'
import { detect } from '../src/detect/index.ts'
import type { Detection } from '../src/detect/types.ts'
import { systemKiller, taskkillCommand } from '../src/dev/tree-end.ts'
import { composeManifest } from '../src/manifest/compose.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import { pathWith, writeStandIn } from './stand-in.ts'

export const SYNCED_DOCS = join(REPO_ROOT, 'packages/sdk/tests/synced-docs')
export const EXPECTED_TO_FAIL = '(expected to fail)'

export type Body = (context: TestContext) => unknown

/** A row the code keeps today; `timeout` for one that builds a project with a framework's own tools. */
export function holds (title: string, body: Body, timeout?: number): void {
  it(title, body, timeout)
}

/** A row the code does not keep yet: green while it fails. Change this call to `holds` when the row starts passing. */
export function fails (title: string, body: Body, timeout?: number): void {
  if (process.env['ORIVON_DOCS_ROWS'] === 'live') it(`${EXPECTED_TO_FAIL} ${title}`, body, timeout)
  else it.fails(`${EXPECTED_TO_FAIL} ${title}`, body, timeout)
}

const pages = new Map<string, Promise<Page>>()

/** The page `name` of the synced documentation. */
export function pageOf (name: string): Promise<Page> {
  let held = pages.get(name)
  if (held === undefined) {
    held = readPageFrom(SYNCED_DOCS, name)
    pages.set(name, held)
  }
  return held
}

/** `file:line`, as a row is named. */
export const at = (place: { file: string, line: number }): string => `${place.file}:${String(place.line)}`

/** `file:line` of the row at `index` of a table. */
export const rowAt = (table: { file: string, lines: readonly number[] }, index: number): string => `${table.file}:${String(table.lines[index])}`

const folders: string[] = []
afterAll(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

/** Writes `files` (relative path to text) into a new temporary folder under `parent` and returns it. */
export function writeFolder (files: Readonly<Record<string, string>>, parent = tmpdir()): string {
  const root = mkdtempSync(join(parent, 'orivon-sdk-docs-pages-'))
  folders.push(root)
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}

/** Writes `files` into a new temporary folder with this repository's own Vite linked into its `node_modules`, as a project that installs Vite has it. */
export function writeFolderWithVite (files: Readonly<Record<string, string>>): string {
  const root = writeFolder(files)
  mkdirSync(join(root, 'node_modules'), { recursive: true })
  symlinkSync(join(REPO_ROOT, 'node_modules/vite'), join(root, 'node_modules/vite'), 'junction')
  return root
}

/** The project a folder holds, or the sentence of the finding that says why there is none. */
export function projectOf (dir: string): Project {
  const loaded = loadProject(dir)
  if (loaded.project === undefined) throw new Error(`no project in ${dir}: ${loaded.findings.map((finding) => finding.what).join('; ')}`)
  return loaded.project
}

/** What detection finds in the project of `files`. */
export async function detected (files: Readonly<Record<string, string>>): Promise<Detection> {
  return detect(projectOf(writeFolder(files)))
}

export const NO_DETECTION: Detection = { uses: [], rows: [], capabilities: {}, warnings: [] }

/** The manifest the project of `files` serves when detection finds nothing, and what is wrong with it. */
export function composed (files: Readonly<Record<string, string>>): ReturnType<typeof composeManifest> & { project: Project } {
  const project = projectOf(writeFolder(files))
  return { project, ...composeManifest(project, NO_DETECTION) }
}

/** The manifest the project of `files` serves with what detection finds in it, and what is wrong with it. */
export async function manifestOf (files: Readonly<Record<string, string>>): Promise<ReturnType<typeof composeManifest>> {
  const project = projectOf(writeFolder(files))
  return composeManifest(project, await detect(project))
}

/** A small plain-HTML project whose one script is `code`, the shape every fixture of a permission row has. */
export function plainSite (code: string, script = 'main.js', extra: Readonly<Record<string, string>> = {}): Record<string, string> {
  return {
    'orivon.json': '{ "framework": "html" }\n',
    'package.json': '{ "name": "acme-shop", "version": "1.0.0" }\n',
    'index.html': `<!doctype html>\n<html><body><script type="module" src="./${script}"></script></body></html>\n`,
    [script]: code,
    ...extra
  }
}

const COMMANDS = join(import.meta.dirname, '..', 'src', 'commands')
type CommandLine = (argv: readonly string[]) => Promise<{ ok: boolean, message: string }>
let table: Promise<CommandLine> | undefined

/** Whether the command line is one the command table takes: the real table, with each command's own `run` made to answer 0. */
export function commandTable (): Promise<CommandLine> {
  table ??= (async () => {
    for (const file of readdirSync(COMMANDS).filter((name) => name.endsWith('.ts'))) {
      vi.doMock(join(COMMANDS, file), async (original: () => Promise<object>) => ({ ...(await original()), run: () => Promise.resolve(0) }))
    }
    const { main } = await import('../src/main.ts')
    return async (argv) => {
      const err: string[] = []
      const code = await main(argv, { cwd: tmpdir(), env: {}, out: () => undefined, err: (line) => err.push(line) })
      return { ok: code === 0, message: err.join('\n') }
    }
  })()
  return table
}

const EXECUTABLE = join(REPO_ROOT, 'packages/sdk/bin/orivon-sdk.js')

/** The lines the command line prints, standard output first, and its exit code. `until` ends the run (and kills it) at the first line it matches, and `limit` milliseconds end it in any case; `env` is added to this process's own. */
/**
 * Ends the run of `child` and what it started. Windows has no signal one process can send another: `kill` ends `child` at once,
 * before it can end its dev server, so there the tree is ended with the system's `taskkill`, as `start` ends its own.
 */
function endRun (child: ChildProcess, signal: NodeJS.Signals): void {
  if (process.platform !== 'win32' || child.pid === undefined) {
    child.kill(signal)
    return
  }
  const { file, args } = taskkillCommand(child.pid, process.env)
  void systemKiller.run(file, args)
}

/** A run of the command line in `cwd`, ended once a line matches `until`, or after `limit` ms: a build takes 20 s and more on Windows in a full run. */
export function runCli (cwd: string, argv: readonly string[], until?: RegExp, limit = 60_000, env: NodeJS.ProcessEnv = {}): Promise<{ code: number | null, lines: string[], text: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [EXECUTABLE, ...argv], { cwd, env: { ...process.env, NO_COLOR: '1', ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
    let text = ''
    const lines = (): string[] => text.split('\n').filter((line) => line !== '')
    const finish = (code: number | null): void => {
      clearTimeout(timer)
      resolve({ code, lines: lines(), text })
    }
    const timer = setTimeout(() => { endRun(child, 'SIGKILL') }, limit)
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (chunk: Buffer) => {
        text += chunk.toString()
        if (until !== undefined && lines().some((line) => until.test(line))) endRun(child, 'SIGTERM')
      })
    }
    child.on('error', reject)
    child.on('close', finish)
  })
}

/** A port nothing listens on. */
export function freePort (): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })
}

/**
 * What `start` prints in the project of `files`, written by `write`: its `orivon.json` takes a free `port`, and the run ends at the
 * ready line. The port is returned for the page's `4780`.
 */
export async function startOutput (files: Readonly<Record<string, string>>, write: (files: Readonly<Record<string, string>>) => string = writeFolder): Promise<{ lines: string[], text: string, port: number }> {
  const port = await freePort()
  const settings = JSON.parse(files['orivon.json'] ?? '{}') as Record<string, unknown>
  const dir = write({ ...files, 'orivon.json': JSON.stringify({ ...settings, port }) })
  return { ...await runCli(dir, ['start'], /^Web3site ready/), port }
}

/** The block of a printed text that starts at the line `header`: that line, the indented lines after it, and a summary line after one blank line. */
export function blockAfter (text: string, header: string): string {
  const lines = text.split('\n')
  const start = lines.indexOf(header)
  if (start === -1) return ''
  let end = start + 1
  while (lines[end]?.startsWith('  ') === true) end += 1
  if (lines[end] === '' && /^\d+ \w/.test(lines[end + 1] ?? '')) end += 2
  return lines.slice(start, end).join('\n')
}

/** The page's block with its `4780` the port the run listened on. */
export const atPort = (block: string, port: number): string => block.replace(/\b4780\b/g, String(port))

/** The text of a file of `lines`, each at the line number its key gives and the lines between empty. */
export function placed (lines: Readonly<Record<number, string>>): string {
  const last = Math.max(...Object.keys(lines).map(Number))
  return `${Array.from({ length: last }, (_none, index) => lines[index + 1] ?? '').join('\n')}\n`
}

/** The folder of the template for `framework` in `language`: `templates/web3site-<framework>`, and `-js` for the JavaScript twin. */
export function templateDir (framework: string, language: string | null): string {
  return join(REPO_ROOT, 'templates', `web3site-${framework}${language === 'js' ? '-js' : ''}`)
}

/**
 * A copy of the template's files in a new folder under `parent`, as `init` writes them into a project, with `file` written as `text`:
 * what `init` keeps out (the template's own `template.json`, `smoke.test.ts` and `smoke.lock.json`, its README and licence, and the desktop
 * shell) is not here either, so a type check of the folder never reads the smoke's test; throws when the template does not exist.
 */
export function templateWith (framework: string, language: string | null, file: string, text: string, parent = tmpdir()): string {
  const source = templateDir(framework, language)
  if (!existsSync(source)) throw new Error(`there is no template at ${source}`)
  const files: Record<string, string> = {}
  for (const { from, to } of templatePlan(parent, source).paths) {
    if (from.split('/').includes('node_modules')) continue
    files[to] = readFileSync(join(source, from), 'utf8')
  }
  return writeFolder({ ...files, [file]: text }, parent)
}

/** The text of `file` in the template for `framework`; throws when the template or the file is not there. */
export function templateText (framework: string, file: string): string {
  const path = join(templateDir(framework, null), file)
  if (!existsSync(path)) throw new Error(`the template for ${framework} has no ${file} (looked at ${path})`)
  return readFileSync(path, 'utf8')
}

/** Every file under `dir` as its path from `dir` to its text, leaving out `node_modules` and the SDK's own `.orivon` folder. */
export function treeOf (dir: string): Record<string, string> {
  const files: Record<string, string> = {}
  const visit = (relative: string): void => {
    for (const entry of readdirSync(join(dir, relative), { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.orivon') continue
      const path = relative === '' ? entry.name : `${relative}/${entry.name}`
      if (entry.isDirectory()) visit(path)
      else files[path] = readFileSync(join(dir, path), 'utf8')
    }
  }
  visit('')
  return files
}

/** What `build` makes of the project of `files`: its exit code, what it printed, and the files under the folder `out` as paths from it. */
export async function built (files: Readonly<Record<string, string>>, out: string): Promise<{ code: number | null, text: string, files: Record<string, string> }> {
  const dir = writeFolder(files)
  const result = await runCli(dir, ['build'])
  const folder = join(dir, out)
  const tree = existsSync(folder) ? treeOf(folder) : {}
  return { code: result.code, text: result.text, files: tree }
}

/** The configuration the boot script of a built Electron app calls `__orivonElectronBoot` with; throws when the build wrote no boot script. */
export function bootConfigOf (files: Readonly<Record<string, string>>): Record<string, unknown> {
  const name = Object.keys(files).find((path) => /^orivon-electron\/boot\.[^/]+\.js$/.test(path))
  if (name === undefined) throw new Error(`the build wrote no orivon-electron/boot.<hash>.js (it wrote ${Object.keys(files).join(', ') || 'nothing'})`)
  const call = /__orivonElectronBoot\((\{[\s\S]*\})\)\s*;?\s*$/.exec(files[name] as string)
  if (call === null) throw new Error(`${name} does not end with a call of __orivonElectronBoot`)
  return JSON.parse(call[1] as string) as Record<string, unknown>
}

/** How long `start` and `preview` may take to say where they serve: a runner of GitHub's takes up to 20 seconds, a test 60 at most. */
const READY_MS = 45_000

/** What the running `start` answers at `path`: the project of `files` takes a free port, and the run ends once it has answered. */
export async function servedAt (files: Readonly<Record<string, string>>, path: string): Promise<{ status: number, text: string }> {
  return await whileServing(files, async (port) => {
    const response = await fetch(`http://127.0.0.1:${String(port)}${path}`)
    return { status: response.status, text: await response.text() }
  })
}

/** What `task` answers, run while `start` serves the project of `files` on a free port, which it is given; the run ends once the task has. */
export async function whileServing<T> (files: Readonly<Record<string, string>>, task: (port: number) => Promise<T>): Promise<T> {
  const port = await freePort()
  const settings = JSON.parse(files['orivon.json'] ?? '{}') as Record<string, unknown>
  const dir = writeFolder({ ...files, 'orivon.json': JSON.stringify({ ...settings, port }) })
  const child = spawn(process.execPath, [EXECUTABLE, 'start'], { cwd: dir, env: { ...process.env, NO_COLOR: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  try {
    await new Promise<void>((resolve, reject) => {
      let text = ''
      const timer = setTimeout(() => { reject(new Error(`start printed no ready line in ${String(READY_MS / 1000)} s: ${text}`)) }, READY_MS)
      const take = (chunk: Buffer): void => {
        text += chunk.toString()
        if (/^Web3site ready/m.test(text)) {
          clearTimeout(timer)
          resolve()
        }
      }
      child.stdout.on('data', take)
      child.stderr.on('data', take)
      child.on('close', () => { clearTimeout(timer); reject(new Error(`start ended before it was ready: ${text}`)) })
    })
    return await task(port)
  } finally {
    endRun(child, 'SIGTERM')
  }
}

/** The headers Chromium sends on a document navigation: what makes a path with no file a route the entry answers. */
export const NAVIGATION = { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8', 'upgrade-insecure-requests': '1' }

/** What the server at `port` answers a GET of `path` carrying `headers`, sent as the browser sends it: `fetch` of Node adds the headers of a script's request, which are not those of a navigation. */
export function getAs (port: number, path: string, headers: Readonly<Record<string, string>> = {}): Promise<{ status: number, text: string }> {
  return new Promise((resolve, reject) => {
    const sent = request({ host: '127.0.0.1', port, path, headers, agent: false }, (reply) => {
      const chunks: Buffer[] = []
      reply.on('data', (chunk: Buffer) => chunks.push(chunk))
      reply.on('end', () => { resolve({ status: reply.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }) })
      reply.on('error', reject)
    })
    sent.on('error', reject)
    sent.end()
  })
}

/** What `task` answers, run while `preview` serves the folder `dir` on a free port, which it is given, with what the command printed so far; the run ends once the task has. */
export async function whilePreviewing<T> (dir: string, task: (port: number, printed: string) => Promise<T>): Promise<T> {
  const port = await freePort()
  const child = spawn(process.execPath, [EXECUTABLE, 'preview', '--port', String(port)], { cwd: dir, env: { ...process.env, NO_COLOR: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let text = ''
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { reject(new Error(`preview printed no address in ${String(READY_MS / 1000)} s: ${text}`)) }, READY_MS)
      const take = (chunk: Buffer): void => {
        text += chunk.toString()
        if (/^Open that address in Orivon/m.test(text)) {
          clearTimeout(timer)
          resolve()
        }
      }
      child.stdout.on('data', take)
      child.stderr.on('data', take)
      child.on('close', () => { clearTimeout(timer); reject(new Error(`preview ended before it served: ${text}`)) })
    })
    return await task(port, text)
  } finally {
    child.kill('SIGTERM')
  }
}

/** Whether something answers at `host`:`port`: a connection is made there before one second ends. */
export function answers (host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ host, port, timeout: 1000 })
    const done = (open: boolean): void => { socket.destroy(); resolve(open) }
    socket.once('connect', () => { done(true) })
    socket.once('error', () => { done(false) })
    socket.once('timeout', () => { done(false) })
  })
}

/** `init` with `argv` in the page's own folder, as `npm install orivon-sdk` leaves it, with an npm that installs nothing: the folder. */
export async function initIn (argv: readonly string[]): Promise<string> {
  const dir = writeFolder({ 'package.json': JSON.stringify({ dependencies: { 'orivon-sdk': '^0.0.0' } }), 'package-lock.json': '{}\n' })
  const bin = writeFolder({})
  writeStandIn(bin, 'npm', '')
  vi.stubEnv('PATH', pathWith(bin))
  try {
    const run = await runCli(dir, ['init', ...argv])
    expect(run.code, run.text).toBe(0)
  } finally {
    vi.unstubAllEnvs()
  }
  return dir
}
