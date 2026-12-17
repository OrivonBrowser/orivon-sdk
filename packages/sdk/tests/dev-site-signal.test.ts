// `dev` in a project with a build as a process: Ctrl+C and a termination request end it with code 0, end the dev server and the
// child it started, and give the proxy's port back at once; and it returns the dev server's own code when that ends by itself.
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { request } from 'node:http'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { bindAndRelease, fakeCommand, listens, siteProject, unusedPort, witness } from './dev-site-support.ts'

const BIN = fileURLToPath(new URL('../bin/orivon-sdk.js', import.meta.url))

const children: ChildProcess[] = []
afterEach(() => { for (const child of children.splice(0)) child.kill('SIGKILL') })

interface Launched {
  child: ChildProcess
  out: () => string[]
  ended: Promise<{ code: number | null, signal: NodeJS.Signals | null }>
  proxy: number
  dev: number
}

/** The command line started in a project whose fake dev server and its child hold the witness open; resolves once it says what to open. */
async function launch (seen: Awaited<ReturnType<typeof witness>>, flags: string[] = []): Promise<Launched> {
  const dev = await unusedPort()
  const proxy = await unusedPort()
  const root = siteProject({ command: fakeCommand(dev, `--witness ${String(seen.port)}`, '--child', ...flags), url: `http://localhost:${String(dev)}`, port: proxy })
  const child = spawn(process.execPath, [BIN, 'dev'], { cwd: root, env: { PATH: process.env['PATH'] ?? '' }, stdio: ['ignore', 'pipe', 'pipe'] })
  children.push(child)
  let printed = ''
  child.stdout?.on('data', (chunk: Buffer) => { printed += chunk.toString('utf8') })
  const ended = new Promise<{ code: number | null, signal: NodeJS.Signals | null }>((resolve) => { child.on('exit', (code, signal) => { resolve({ code, signal }) }) })
  const out = (): string[] => printed.split('\n').filter((line) => line !== '')
  for (let waited = 0; !out().some((line) => line.startsWith('Web3site ready')); waited += 20) {
    if (waited > 20000) throw new Error(`the command did not say what to open: ${printed}`)
    await new Promise((done) => setTimeout(done, 20))
  }
  await seen.connected(2)
  return { child, out, ended, proxy, dev }
}

function poke (port: number, path: string): Promise<void> {
  return new Promise((resolve) => {
    const sent = request({ host: '127.0.0.1', port, path, agent: false }, (reply) => { reply.resume(); reply.on('end', () => { resolve() }); reply.on('error', () => { resolve() }) })
    sent.on('error', () => { resolve() })
    sent.end()
  })
}

describe.skipIf(process.platform === 'win32')('dev in a project with a build: as a process', () => {
  it.each(['SIGINT', 'SIGTERM'] as const)('ends on %s with code 0; the dev server and its child are gone and the proxy port can be bound again at once', async (signal) => {
    const seen = await witness()
    const running = await launch(seen)
    expect(await listens(running.proxy)).toBe(true)
    expect(running.child.kill(signal)).toBe(true)
    expect(await running.ended).toEqual({ code: 0, signal: null })
    await seen.gone()
    expect(await listens(running.proxy)).toBe(false)
    expect(await listens(running.dev)).toBe(false)
    await bindAndRelease(running.proxy)
  }, 60000)

  it('takes a second Ctrl+C while it is ending things as the first: it still exits 0 and leaves nothing behind', async () => {
    const seen = await witness()
    const running = await launch(seen, ['--stubborn'])
    running.child.kill('SIGINT')
    while (await listens(running.proxy)) await new Promise((done) => setTimeout(done, 10))
    running.child.kill('SIGINT')
    expect(await running.ended).toEqual({ code: 0, signal: null })
    await seen.gone()
    await bindAndRelease(running.proxy)
  }, 60000)

  it('ends with the dev server\'s own code when that ends by itself, and ends the child it left behind', async () => {
    const seen = await witness()
    const running = await launch(seen)
    await poke(running.dev, '/__exit/3')
    expect(await running.ended).toEqual({ code: 3, signal: null })
    await seen.gone()
    await bindAndRelease(running.proxy)
  }, 60000)
})
