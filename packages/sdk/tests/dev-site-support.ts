// What the specs of `dev` in a project with a build share: the committed project (an `orivon.json` and a fake dev server) copied
// somewhere writable, the command started on a proxy port the system picks and ended in the spec's own teardown, a witness
// that learns from a socket closing that a process is gone, a clock the spec fires by hand, and a plain server on a port.
import { spawn as nodeSpawn } from 'node:child_process'
import { closeSync, cpSync, existsSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer as plainServer } from 'node:http'
import { connect, createServer } from 'node:net'
import type { Socket } from 'node:net'
import { dirname, join } from 'node:path'
import { afterEach } from 'vitest'
import { parseArgs } from '../src/args.ts'
import { run as dev, spec } from '../src/commands/dev.ts'
import type { DevOptions } from '../src/commands/dev.ts'
import type { Spawner } from '../src/dev/server-process.ts'
import { temporary } from './bundle-support.ts'
import { FIXTURES } from './support.ts'

/** The environment the project's commands run in: nothing but the folder of this Node. */
export const ENV = { PATH: dirname(process.execPath) }

/** The page the fake dev server writes: one inline script. */
export const DEV_PAGE_TEXT = 'from the dev server'

const later: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const close of later.splice(0).reverse()) await close()
})

/**
 * The committed project in a folder of its own: `fake-dev.mjs`, and an `orivon.json` with a build, the manifest keys and the `start`
 * section given (none when `undefined`); a `port` in the section is written as the file's own `port`.
 */
export function siteProject (section: Record<string, unknown> | undefined): string {
  const root = temporary()
  cpSync(`${FIXTURES}dev-site`, root, { recursive: true })
  const { port, ...start } = section ?? {}
  const file = JSON.parse(readFileSync(join(root, 'orivon.json'), 'utf8')) as Record<string, unknown>
  writeFileSync(join(root, 'orivon.json'), JSON.stringify({ ...file, ...(section === undefined ? {} : { start }), ...(port === undefined ? {} : { port }) }))
  return root
}

/** The `start.command` that starts the fake dev server on `port` with the flags given. */
export const fakeCommand = (port: number, ...flags: string[]): string => ['node fake-dev.mjs', '--port', String(port), ...flags].join(' ')

/** A project whose fake dev server is started by the command on a port the spec picked, and answers at `localhost` on it. */
export function fakeProject (port: number, ...flags: string[]): string {
  return siteProject({ command: fakeCommand(port, ...flags), url: `http://localhost:${String(port)}` })
}

/** A port that nothing listens on. */
export function unusedPort (): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const port = (server.address() as { port: number }).port
      server.close(() => { resolve(port) })
    })
  })
}

/** Whether something accepts a connection on 127.0.0.1 at `port`. */
export function listens (port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port }, () => { socket.destroy(); resolve(true) })
    socket.on('error', () => { resolve(false) })
  })
}

/** Binds `port` on 127.0.0.1 and lets it go again, rejecting when it cannot be bound. */
export function bindAndRelease (port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(port, '127.0.0.1', () => { server.close(() => { resolve() }) })
  })
}

/** Holds `port` on 127.0.0.1 until the spec ends. */
export async function holdPort (): Promise<number> {
  const server = createServer()
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', () => { done() }) })
  later.push(() => new Promise<void>((done) => { server.close(() => { done() }) }))
  return (server.address() as { port: number }).port
}

/** A plain HTTP server on `port` (127.0.0.1, or `::1`) that answers every request with the dev page; closed after the spec. */
export async function serve (port: number, host: '127.0.0.1' | '::1' = '127.0.0.1'): Promise<{ close: () => Promise<void> }> {
  const server = plainServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(`<!doctype html><html><head><title>t</title></head><body><script>document.title = "${DEV_PAGE_TEXT}"</script></body></html>`)
  })
  await new Promise<void>((done, fail) => {
    server.once('error', fail)
    server.listen(port, host, () => { done() })
  })
  const close = (): Promise<void> => new Promise<void>((done) => { server.close(() => { done() }); server.closeAllConnections() })
  later.push(close)
  return { close }
}

/** Whether this computer lets a program listen on ::1. */
export async function hasIpv6Loopback (): Promise<boolean> {
  const server = createServer()
  const ok = await new Promise<boolean>((done) => {
    server.once('error', () => { done(false) })
    server.listen(0, '::1', () => { done(true) })
  })
  if (ok) await new Promise<void>((done) => { server.close(() => { done() }) })
  return ok
}

export interface Witness {
  port: number
  /** Settles once `count` processes have connected. */
  connected: (count: number) => Promise<void>
  /** Settles once every process that connected has closed its socket, which a process that ended, or was ended, does. */
  gone: () => Promise<void>
  /** How many processes connected so far. */
  count: () => number
}

/** A server the fake dev server and its child connect to and hold open, so a closed socket is the event that says the process is gone. */
export async function witness (): Promise<Witness> {
  const closes: Promise<void>[] = []
  const open: Socket[] = []
  let sockets = 0
  const waiting: { count: number, done: () => void }[] = []
  const server = createServer((socket) => {
    sockets += 1
    open.push(socket)
    closes.push(new Promise<void>((done) => { socket.once('close', () => { done() }) }))
    socket.on('error', () => undefined)
    for (const wait of waiting.filter((one) => one.count <= sockets)) wait.done()
  })
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', () => { done() }) })
  later.push(async () => {
    for (const socket of open) socket.destroy()
    await new Promise<void>((done) => { server.close(() => { done() }) })
  })
  return {
    port: (server.address() as { port: number }).port,
    connected: (count) => (sockets >= count ? Promise.resolve() : new Promise<void>((done) => { waiting.push({ count, done }) })),
    gone: async () => { await Promise.all(closes) },
    count: () => sockets
  }
}

/** A clock whose timers fire when the spec says so: each `after` is kept with the time asked for. */
export interface HandClock {
  after: (ms: number, then: () => void) => () => void
  /** The times asked for, in the order they were asked. */
  asked: number[]
  /** Settles once a timer has been asked for. */
  armed: () => Promise<void>
  /** Runs every timer asked for and not cancelled. */
  fire: () => void
}

export function handClock (): HandClock {
  const timers: { then: () => void, live: boolean }[] = []
  const asked: number[] = []
  let arm: (() => void) | undefined
  const armed = new Promise<void>((done) => { arm = done })
  return {
    after: (ms, then) => {
      asked.push(ms)
      const timer = { then, live: true }
      timers.push(timer)
      arm?.()
      return () => { timer.live = false }
    },
    asked,
    armed: () => armed,
    fire: () => { for (const timer of timers.splice(0)) if (timer.live) timer.then() }
  }
}

/** A `spawn` that starts what it is asked to start and keeps what it was asked, to show that a start never asked. */
export function spyingSpawn (): { spawn: Spawner, calls: string[] } {
  const calls: string[] = []
  return { calls, spawn: (command, options) => { calls.push(command); return nodeSpawn(command, options) } }
}

export interface Started {
  out: string[]
  err: string[]
  /** Where the proxy listens, or undefined when the command ended without listening. */
  port: number | undefined
  /** Ends the command as Ctrl+C does and gives its exit code. */
  stop: () => Promise<number>
  /** The exit code, once it has ended. */
  done: Promise<number>
  /** Settles with the first line printed so far or later that `found` accepts. */
  line: (found: (line: string) => boolean) => Promise<string>
  /** What the dev server wrote to its standard output and its error output. */
  output: () => string
}

/** `dev` started in `cwd` with `argv`, the proxy on a port the system picks (the one the project file names with `projectPort`), in the environment `env` when one is given, its dev server's output kept in a file, and ended after the spec when it is still running. */
export async function start (cwd: string, argv: readonly string[] = [], options: DevOptions = {}, how: { projectPort?: boolean, env?: NodeJS.ProcessEnv } = {}): Promise<Started> {
  const parsed = parseArgs('dev', argv, spec)
  if (!parsed.ok) throw new Error(parsed.message)
  const out: string[] = []
  const err: string[] = []
  const waiting: { found: (line: string) => boolean, done: (line: string) => void }[] = []
  const said = (line: string): void => {
    out.push(line)
    for (const wait of waiting.filter((one) => one.found(line))) wait.done(line)
  }
  const ending = new AbortController()
  const file = join(temporary(), 'dev-output.txt')
  const descriptor = openSync(file, 'w')
  later.push(() => { closeSync(descriptor) })
  let port: number | undefined
  let listening: (() => void) | undefined
  const reached = new Promise<void>((done) => { listening = done })
  const done = dev(parsed.parsed, { cwd, env: how.env ?? ENV, out: said, err: (line) => err.push(line) }, {
    ...(how.projectPort === true ? {} : { port: 0 }),
    signal: ending.signal,
    listening: (at) => { port = at.port; listening?.() },
    output: descriptor,
    ...options
  })
  void done.then(() => { listening?.() }, () => { listening?.() })
  await reached
  const stop = async (): Promise<number> => {
    ending.abort()
    return done
  }
  later.push(async () => { await stop() })
  return {
    out,
    err,
    port,
    stop,
    done,
    line: (found) => {
      const present = out.find(found)
      return present === undefined ? new Promise<string>((resolve) => { waiting.push({ found, done: resolve }) }) : Promise.resolve(present)
    },
    output: () => (existsSync(file) ? readFileSync(file, 'utf8') : '')
  }
}
