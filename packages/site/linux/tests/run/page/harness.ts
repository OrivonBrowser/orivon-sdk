// The page of a run: it opens the display in the page, starts the program in it, and keeps what the program said.
import '#globals'
import { openDisplay } from '#display'
import { memoryFs } from '#memory-fs'
import { sessionService } from '../../../src/session/page/service.js'
import { sessionEnvironment } from '../../../src/session/session.js'
import { relayNet } from './net.js'
import { ownFiles } from '../../../src/page/own-files.js'

export interface Start {
  readonly command: string
  readonly args: readonly string[]
  readonly env: Readonly<Record<string, string>>
  readonly sha256: string
  readonly gzip?: string
  readonly gzipOnly?: boolean
  /** The arguments of further programs of the same file, each a `spawn` of its own. */
  readonly also?: ReadonlyArray<readonly string[]>
  readonly files: ReadonlyArray<{ readonly path: string, readonly url: string, readonly sha256: string }>
  readonly ahead?: readonly string[]
  /** The page's D-Bus session, with the portal that says light or dark. */
  readonly session?: boolean
  /** The address of the run's relay: the site has `orivon.net`. */
  readonly net?: string
}
export interface Said { output: string, exit: { code: number | null, signal: string | null } | null, error: string | null }

const said: Said = { output: '', exit: null, error: null }
// What each program said, the first one's being `said`.
const all: Said[] = []
let display: ReturnType<typeof openDisplay> | undefined

async function start (what: Start): Promise<number> {
  const parent = document.getElementById('display')
  if (parent === null) throw new Error('the page has no display element')
  if (display === undefined) {
    // The browser gives a site its files; here they are kept in memory, with no other capability but a network asked for.
    Object.assign(globalThis, { orivon: { fs: memoryFs, ...(what.net === undefined ? {} : { net: relayNet(what.net) }) } })
    display = openDisplay({ parent, workerUrl: '/display.js', own: ownFiles(), ...(what.session === true ? { services: [sessionService()] } : {}) })
  }
  const shown = await display
  const mine: Said = all.length === 0 ? said : { output: '', exit: null, error: null }
  const index = all.push(mine) - 1
  mine.exit = null
  const options = { sha256: what.sha256, ...(what.gzip === undefined ? {} : { gzip: what.gzip }), ...(what.gzipOnly === true ? { gzipOnly: true } : {}), env: { ...(what.session === true ? sessionEnvironment() : {}), ...what.env }, cwd: '/orivon/app', files: [...what.files], ...(what.ahead === undefined ? {} : { ahead: what.ahead }) }
  const child = shown.spawn(what.command, [...what.args], options)
  for (const args of what.also ?? []) shown.spawn(what.command, [...args], options).stderr?.on('data', (data: Uint8Array | string) => { console.log(typeof data === 'string' ? data : new TextDecoder().decode(data.slice())) })
  const decoder = new TextDecoder()
  const keep = (data: Uint8Array | string): void => { mine.output += typeof data === 'string' ? data : decoder.decode(data.slice(), { stream: true }) }
  child.stdout?.on('data', keep)
  child.stderr?.on('data', keep)
  child.on('error', (error: unknown) => { mine.error = String(error) })
  child.on('exit', (code: number | null, signal: string | null) => { mine.exit = { code, signal } })
  stop = async () => {
    ;(child as unknown as { kill (signal: string): void }).kill('SIGKILL')
    await new Promise<void>((done) => { if (mine.exit !== null) done(); else child.on('exit', () => { done() }) })
    // The next start is the first one again.
    all.length = 0
  }
  return index
}

let stop = async (): Promise<void> => {}

// The stand-in's type says nothing of what the run's memory files answer.
const written = memoryFs as unknown as { readdir: (path: string) => Promise<string[]>, readFile: (path: string) => Promise<Uint8Array> }

/** A file the program wrote, found by its name in the site's folders, and undefined where there is none. */
async function read (name: string, folder = ''): Promise<Uint8Array | undefined> {
  for (const entry of await written.readdir(folder).catch(() => [] as string[])) {
    const path = folder === '' ? entry : `${folder}/${entry}`
    if (entry === name) return await written.readFile(path).catch(() => undefined)
    const inside = await read(name, path)
    if (inside !== undefined) return inside
  }
  return undefined
}

Object.assign(globalThis, { harness: { start, said, all, read, stop: () => stop() } })
