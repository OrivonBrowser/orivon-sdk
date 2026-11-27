// `preview` as a process: Ctrl+C and a termination request end it with code 0 and give its port back at once.
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import * as words from '../src/words.ts'
import { ask, freePort, listens, previewCopy } from './preview-support.ts'

const BIN = fileURLToPath(new URL('../bin/orivon-sdk.js', import.meta.url))

const children: ChildProcess[] = []
afterEach(() => { for (const child of children.splice(0)) child.kill('SIGKILL') })

interface Launched {
  out: () => string[]
  ended: Promise<{ code: number | null, signal: NodeJS.Signals | null }>
  child: ChildProcess
}

/** The command line started in a project, and what it printed so far; resolves once it has said what it is. */
async function launch (port: number): Promise<Launched> {
  const child = spawn(process.execPath, [BIN, 'preview', '--port', String(port)], { cwd: previewCopy(), env: { PATH: process.env['PATH'] ?? '' }, stdio: ['ignore', 'pipe', 'pipe'] })
  children.push(child)
  let printed = ''
  child.stdout?.on('data', (chunk: Buffer) => { printed += chunk.toString('utf8') })
  const ended = new Promise<{ code: number | null, signal: NodeJS.Signals | null }>((resolve) => { child.on('exit', (code, signal) => { resolve({ code, signal }) }) })
  const out = (): string[] => printed.split('\n').filter((line) => line !== '')
  for (let waited = 0; !out().includes(words.previewNot); waited += 20) {
    if (waited > 15000) throw new Error(`the command did not say what it is: ${printed}`)
    await new Promise((done) => setTimeout(done, 20))
  }
  return { out, ended, child }
}

describe.skipIf(process.platform === 'win32')('preview: the signals that end it', () => {
  it.each(['SIGINT', 'SIGTERM'] as const)('ends on %s with code 0, after answering, and the port can be bound again at once', async (signal) => {
    const port = await freePort()
    const running = await launch(port)
    expect((await ask(port, '/app.js')).status).toBe(200)
    expect(running.child.kill(signal)).toBe(true)
    expect(await running.ended).toEqual({ code: 0, signal: null })
    expect(running.out().at(-1)).toBe(words.previewRequest('GET', '/app.js', 200, 'app.js'))
    expect(await listens(port)).toBe(false)
    const again = createServer()
    await new Promise<void>((done, fail) => { again.on('error', fail); again.listen(port, '127.0.0.1', () => { done() }) })
    await new Promise<void>((done) => { again.close(() => { done() }) })
  }, 30000)

  it('ends while a client holds its connection open, and does not wait for it', async () => {
    const port = await freePort()
    const running = await launch(port)
    const { createConnection } = await import('node:net')
    const held = createConnection({ host: '127.0.0.1', port })
    await new Promise<void>((done) => { held.on('connect', () => { done() }) })
    // The server ends with half a request read or unread: the client is cut off, by a reset where bytes of it were still unread.
    held.on('error', () => undefined)
    const cut = new Promise<void>((done) => { held.on('close', () => { done() }) })
    held.write('GET /app.js HTTP/1.1\r\nHost: 127.0.0.1\r\n')
    running.child.kill('SIGINT')
    expect(await running.ended).toEqual({ code: 0, signal: null })
    await cut
    held.destroy()
  }, 30000)
})
