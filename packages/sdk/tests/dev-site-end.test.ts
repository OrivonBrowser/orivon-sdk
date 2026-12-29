// How `dev` in a project with a build ends: on a signal, when the dev server ends by itself, when it ends before it ever answers,
// and that nothing it started outlives it. A process is known to be gone from the socket it held open to the spec closing.
import { request } from 'node:http'
import { describe, expect, it } from 'vitest'
import * as words from '../src/words.ts'
import { bindAndRelease, fakeCommand, listens, siteProject, start, unusedPort, witness } from './dev-site-support.ts'

const openLine = (line: string): boolean => line.startsWith('Web3site ready')
const POSIX = process.platform !== 'win32'

/** One request straight to the dev server, which may end before it answers. */
function poke (port: number, path: string): Promise<void> {
  return new Promise((resolve) => {
    const sent = request({ host: '127.0.0.1', port, path, agent: false }, (reply) => { reply.resume(); reply.on('end', () => { resolve() }); reply.on('error', () => { resolve() }) })
    sent.on('error', () => { resolve() })
    sent.end()
  })
}

/** A project whose dev server is the fake one, joined to the witness, with the flags given. */
async function witnessed (...flags: string[]): Promise<{ root: string, dev: number, command: string, seen: Awaited<ReturnType<typeof witness>> }> {
  const seen = await witness()
  const dev = await unusedPort()
  const command = fakeCommand(dev, `--witness ${String(seen.port)}`, ...flags)
  return { root: siteProject({ command, url: `http://localhost:${String(dev)}` }), dev, command, seen }
}

describe.skipIf(!POSIX)('dev in a project with a build: a signal', () => {
  it('closes the proxy, ends the dev server and the child it started, and exits 0 with the proxy port free at once', async () => {
    const { root, seen } = await witnessed('--child')
    const started = await start(root)
    await started.line(openLine)
    await seen.connected(2)
    const port = started.port as number
    expect(await listens(port)).toBe(true)
    expect(await started.stop()).toBe(0)
    await seen.gone()
    expect(await listens(port)).toBe(false)
    await bindAndRelease(port)
  }, 30000)

  it('ends what ignores the request to end once the grace period is over', async () => {
    const { root, seen } = await witnessed('--child', '--stubborn')
    const started = await start(root, [], { graceMs: 200 })
    await started.line(openLine)
    await seen.connected(2)
    expect(await started.stop()).toBe(0)
    await seen.gone()
  }, 30000)

  it('during the wait, before the dev server answers: ends it and exits 0', async () => {
    const { root, command, seen } = await witnessed('--no-listen')
    const started = await start(root)
    await seen.connected(1)
    expect(await started.stop()).toBe(0)
    await seen.gone()
    expect(started.out).toEqual([words.devStarting(command), ...words.startOwnCommand('site')])
    await bindAndRelease(started.port as number)
  }, 30000)
})

describe.skipIf(!POSIX)('dev in a project with a build: the dev server ends by itself', () => {
  it('closes the proxy and exits with the dev server\'s code, and ends what it left running', async () => {
    const { root, dev, seen } = await witnessed('--child')
    const started = await start(root)
    await started.line(openLine)
    await seen.connected(2)
    await poke(dev, '/__exit/3')
    expect(await started.done).toBe(3)
    expect(started.out.at(-1)).toBe(words.devServerEnded(3))
    await seen.gone()
    expect(await listens(started.port as number)).toBe(false)
    await bindAndRelease(started.port as number)
  }, 30000)

  it('exits 0 when the dev server ends with 0', async () => {
    const { root, dev, seen } = await witnessed()
    const started = await start(root)
    await started.line(openLine)
    await seen.connected(1)
    await poke(dev, '/__exit/0')
    expect(await started.done).toBe(0)
    expect(started.out.at(-1)).toBe(words.devServerEnded(0))
  }, 30000)

  it('exits 1 when a signal ended it, and names the signal (the command is `exec`ed, so the process the shell started is the dev server itself)', async () => {
    const seen = await witness()
    const dev = await unusedPort()
    const command = `exec ${fakeCommand(dev, `--witness ${String(seen.port)}`)}`
    const started = await start(siteProject({ command, url: `http://localhost:${String(dev)}` }))
    await started.line(openLine)
    await seen.connected(1)
    await poke(dev, '/__kill/SIGKILL')
    expect(await started.done).toBe(1)
    expect(started.out.at(-1)).toBe(words.devServerSignalled('SIGKILL'))
    await seen.gone()
    await bindAndRelease(started.port as number)
  }, 30000)
})

describe('dev in a project with a build: the dev server ends before it ever answers', () => {
  it('says so as a problem with the dev server\'s code, returns it, and leaves the proxy port free', async () => {
    const dev = await unusedPort()
    const command = fakeCommand(dev, '--exit-code 3')
    const started = await start(siteProject({ command, url: `http://localhost:${String(dev)}` }))
    expect(await started.done).toBe(3)
    expect(started.out, 'what to try is said again, below what the dev server printed').toEqual([words.devStarting(command), ...words.startOwnCommand('site'), `problem orivon.json: ${words.devServerEndedFirst(command, 3, `http://localhost:${String(dev)}`)}`, ...words.startOwnCommand('site')])
    await bindAndRelease(started.port as number)
  }, 30000)

  it('returns 1 for a dev server that ended with 0 before it answered: nothing answered, so it is not a success', async () => {
    const dev = await unusedPort()
    const command = fakeCommand(dev, '--exit-code 0')
    const started = await start(siteProject({ command, url: `http://localhost:${String(dev)}` }))
    expect(await started.done).toBe(1)
    expect(started.out.at(-3)).toBe(`problem orivon.json: ${words.devServerEndedFirst(command, 0, `http://localhost:${String(dev)}`)}`)
  }, 30000)
})
