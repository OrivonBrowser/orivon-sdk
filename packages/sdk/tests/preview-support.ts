// What the specs of `preview` share: the committed project copied somewhere writable, one command started on a port the
// system picks and ended in the spec's own teardown, and a client that sends the request line as written.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import type { OutgoingHttpHeaders } from 'node:http'
import { createConnection, createServer } from 'node:net'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import { parseArgs } from '../src/args.ts'
import { run as preview, spec } from '../src/commands/preview.ts'
import type { PreviewOptions } from '../src/commands/preview.ts'
import { temporary } from './bundle-support.ts'
import { FIXTURES } from './support.ts'

/** The headers Chromium sends on a document navigation, as the browser's own test writes them. */
export const NAVIGATION = {
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'upgrade-insecure-requests': '1'
}

/** What an outside file holds: no response may ever carry it. */
export const SECRET = 'the bytes of a file outside the site folder'

/** The committed project with a root entry, a page in a folder, a script, a name with a space and a file under a dot folder, copied; and a file outside its site folder that no request may reach. */
export function previewCopy (): string {
  const root = temporary()
  cpSync(`${FIXTURES}preview`, root, { recursive: true })
  writeFileSync(join(root, 'secret.txt'), SECRET)
  mkdirSync(join(root, 'outside'), { recursive: true })
  writeFileSync(join(root, 'outside', 'index.html'), SECRET)
  return root
}

export interface Started {
  out: string[]
  err: string[]
  /** Where it listens, or undefined when the command ended without listening. */
  at: { address: string, port: number } | undefined
  /** Ends the command as Ctrl+C does and gives its exit code. */
  stop: () => Promise<number>
  /** The exit code, once it has ended. */
  done: Promise<number>
}

const open: (() => Promise<number>)[] = []

afterEach(async () => {
  for (const stop of open.splice(0)) await stop()
})

/** `preview` started in `cwd` with `argv`, on a port the system picks unless `argv` names one, and ended after the spec when it is still running. */
export async function start (cwd: string, argv: readonly string[] = [], options: PreviewOptions = {}): Promise<Started> {
  const parsed = parseArgs('preview', argv, spec)
  if (!parsed.ok) throw new Error(parsed.message)
  const out: string[] = []
  const err: string[] = []
  const ending = new AbortController()
  let at: Started['at']
  let ended = false
  const done = preview(parsed.parsed, { cwd, env: {}, out: (line) => out.push(line), err: (line) => err.push(line) }, {
    ...(argv.includes('--port') ? {} : { port: 0 }),
    signal: ending.signal,
    listening: (where) => { at = where },
    ...options
  })
  void done.then(() => { ended = true }, () => { ended = true })
  await until(() => at !== undefined || ended)
  const stop = (): Promise<number> => {
    ending.abort()
    return done
  }
  open.push(stop)
  return { out, err, at, stop, done }
}

async function until (found: () => boolean): Promise<void> {
  for (let waited = 0; !found(); waited += 5) {
    if (waited > 8000) throw new Error('the command neither listened nor ended')
    await new Promise((done) => setTimeout(done, 5))
  }
}

export interface Reply {
  status: number
  headers: Record<string, string | string[] | undefined>
  body: Buffer
}

/** One request sent as written: `path` is the request target to the letter, with no tidying by a URL parser. */
export function ask (port: number, path: string, how: { method?: string, headers?: OutgoingHttpHeaders } = {}): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const sent = request({ host: '127.0.0.1', port, path, method: how.method ?? 'GET', headers: how.headers ?? {}, agent: false }, (reply) => {
      const chunks: Buffer[] = []
      reply.on('data', (chunk: Buffer) => chunks.push(chunk))
      reply.on('end', () => { resolve({ status: reply.statusCode ?? 0, headers: reply.headers, body: Buffer.concat(chunks) }) })
      reply.on('error', reject)
    })
    sent.on('error', reject)
    sent.end()
  })
}

/** The bytes the server sends back for `bytes` written to a socket as they are, for a request line `http.request` would refuse to send. */
export function raw (port: number, bytes: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    const socket = createConnection({ host: '127.0.0.1', port }, () => { socket.write(bytes) })
    socket.on('data', (chunk: Buffer) => chunks.push(chunk))
    socket.on('close', () => { resolve(Buffer.concat(chunks)) })
    socket.on('error', reject)
    setTimeout(() => { socket.destroy() }, 1500)
  })
}

/** A port the system picks, free until something takes it: for a command that must be given the port it listens on. */
export function freePort (): Promise<number> {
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
    const socket = createConnection({ host: '127.0.0.1', port }, () => { socket.destroy(); resolve(true) })
    socket.on('error', () => { resolve(false) })
  })
}

export const text = (reply: Reply): string => reply.body.toString('utf8')

export const bytesOf = (root: string, ...path: string[]): Buffer => readFileSync(join(root, ...path))
