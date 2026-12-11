// The dev server of an Electron app's page (`electron.start`, a server of the page alone, such as Vite's), started as a site's dev
// server is (`dev/server-process.ts`): in a group of its own, so that ending it ends everything it started. `orivon.json` names no
// address for it, so its output is read for the one it serves at: the first `http://` or `https://` address on loopback it prints
// (`localhost`, `127.x.x.x`, `[::1]`), with a terminal's colour codes taken out. Its output is passed on as it comes.
import { spawn } from 'node:child_process'
import type { Readable, Writable } from 'node:stream'
import { startServer } from '../dev/server-process.ts'
import type { Ended, ServerProcess } from '../dev/server-process.ts'
import { accepts, waitForAddress } from '../dev/wait.ts'

/** An address on loopback as a dev server prints it: scheme, host and port. */
const LOOPBACK = /\b(https?):\/\/(localhost|127(?:\.\d{1,3}){3}|\[::1\]):(\d{1,5})(?![\d])/i
/** A terminal's codes for colour and the cursor, which a dev server may write inside the address. */
const CONTROL = /\u001b\[[0-9;?]*[ -/]*[@-~]/g
/** How much of the output before a chunk is read with it, so an address split between two chunks is still found. */
const CARRY = 512

export interface DevServer {
  process: ServerProcess
  /** The first loopback address the command printed; never settles when it prints none (`process.ended` says when it ended). */
  printed: Promise<URL>
}

/** The first loopback address in `text`, or undefined. */
export function printedAddress (text: string): URL | undefined {
  const found = LOOPBACK.exec(text.replace(CONTROL, ''))
  if (found === null) return undefined
  try {
    return new URL(`${(found[1] ?? '').toLowerCase()}://${found[2] ?? ''}:${found[3] ?? ''}`)
  } catch {
    return undefined
  }
}

/** `command` started in `root` with `env`, its output passed to `out` and `err` and read for the address it serves at. */
export function startDevServer (command: string, root: string, env: NodeJS.ProcessEnv, out: Writable = process.stdout, err: Writable = process.stderr): DevServer {
  let found: (url: URL) => void = () => undefined
  const printed = new Promise<URL>((resolve) => { found = resolve })
  let before = ''
  let done = false
  const read = (chunk: Buffer): void => {
    if (done) return
    const text = `${before}${chunk.toString('utf8')}`
    const url = printedAddress(text)
    if (url === undefined) {
      before = text.slice(-CARRY)
      return
    }
    done = true
    before = ''
    found(url)
  }
  const pass = (from: Readable | null, to: Writable): void => {
    from?.on('data', read)
    from?.pipe(to, { end: false })
  }
  const started = startServer({
    command,
    root,
    env,
    output: 'inherit',
    spawn: (text, options) => {
      const child = spawn(text, { ...options, stdio: ['ignore', 'pipe', 'pipe'] })
      pass(child.stdout, out)
      pass(child.stderr, err)
      return child
    }
  })
  return { process: started, printed }
}

export type Reached = { kind: 'answered', upstream: string } | { kind: 'ended', ended: Ended } | { kind: 'stopped' }

/**
 * Waits for `server` to answer at the address it printed: the upstream the proxy reaches it at, by the address that accepted the
 * connection (`127.0.0.1` or `::1` for `localhost`); or that it ended first, or that `stop` aborted. `waiting` is said once when it
 * has printed no address after a while, and again with the address when nothing answers there after a while.
 */
export async function reached (server: DevServer, stop: AbortSignal, waiting: (address: string | undefined) => void, noticeMs: number): Promise<Reached | { kind: 'https', address: string }> {
  const halt = new AbortController()
  const signal = AbortSignal.any([stop, halt.signal])
  const stopped = new Promise<{ kind: 'stopped' }>((resolve) => {
    if (signal.aborted) resolve({ kind: 'stopped' })
    else signal.addEventListener('abort', () => { resolve({ kind: 'stopped' }) }, { once: true })
  })
  const ended = server.process.ended.then((how) => ({ kind: 'ended' as const, ended: how }))
  const notice = setTimeout(() => { waiting(undefined) }, noticeMs)
  try {
    const first = await Promise.race([server.printed.then((url) => ({ kind: 'printed' as const, url })), ended, stopped])
    clearTimeout(notice)
    if (first.kind !== 'printed') return first
    if (first.url.protocol !== 'http:') return { kind: 'https', address: first.url.origin }
    let accepted = await accepts(first.url, signal)
    if (accepted === undefined) {
      const found: { at?: string } = {}
      const answered = waitForAddress(first.url, { signal, onNotice: () => { waiting(first.url.origin) }, onFound: (address) => { found.at = address } })
      const next = await Promise.race([answered.then((result) => (result === 'answered' ? { kind: 'found' as const } : { kind: 'stopped' as const })), ended])
      if (next.kind !== 'found') return next
      accepted = found.at
    }
    const upstream = new URL(first.url.origin)
    if (accepted !== undefined && accepted !== '') upstream.hostname = accepted.includes(':') ? `[${accepted}]` : accepted
    return { kind: 'answered', upstream: upstream.origin }
  } finally {
    clearTimeout(notice)
    halt.abort()
  }
}
