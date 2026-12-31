// `dev` in a project whose dev command is one of its own package.json scripts, as `init` writes it (`npm run dev`): the package
// manager and the shell it starts stand between the command and the dev server, and a signal still ends every one of them.
import { spawn as nodeSpawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { delimiter, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Spawner } from '../src/dev/server-process.ts'
import { temporary } from './bundle-support.ts'
import { ENV, bindAndRelease, fakeCommand, listens, siteProject, start, unusedPort, witness } from './dev-site-support.ts'

const POSIX = process.platform !== 'win32'

// npm is not beside every Node: the folder of this computer's npm is added where it stands elsewhere.
const NPM_AT = [ENV.PATH, ...(process.env['PATH'] ?? '').split(delimiter)].find((dir) => dir !== '' && existsSync(join(dir, 'npm')))
const env = { PATH: NPM_AT === undefined || NPM_AT === ENV.PATH ? ENV.PATH : `${ENV.PATH}${delimiter}${NPM_AT}` }

/** A project whose `dev` script starts the fake dev server and whose dev command is the run of that script by npm. */
async function scripted (...flags: string[]): Promise<{ root: string, dev: number, seen: Awaited<ReturnType<typeof witness>> }> {
  const seen = await witness()
  const dev = await unusedPort()
  const root = siteProject({ command: 'npm run dev', url: `http://localhost:${String(dev)}` })
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', scripts: { dev: `${fakeCommand(dev, `--witness ${String(seen.port)}`, ...flags)} && :` } }))
  // The commands here run with the folder of this Node as their whole PATH, so npm is told where the shell is, and not to write logs or look for a newer version of itself.
  writeFileSync(join(root, '.npmrc'), `script-shell=/bin/sh\nupdate-notifier=false\nfund=false\naudit=false\nlogs-max=0\ncache=${temporary()}\n`)
  return { root, dev, seen }
}

describe.skipIf(!POSIX || NPM_AT === undefined)('dev through the project\'s own script', () => {
  it('ends the dev server, the package manager and the shell between them, and what the server started, on a signal', async () => {
    const { root, dev, seen } = await scripted('--child', '--record record.json')
    let leader: number | undefined
    const spawn: Spawner = (command, options) => {
      const child = nodeSpawn(command, options)
      leader = child.pid
      return child
    }
    const started = await start(root, [], { spawn }, { env })
    await started.line((line) => line.startsWith('Web3site ready'))
    await seen.connected(2)
    const record = JSON.parse(readFileSync(join(root, 'record.json'), 'utf8')) as { pid: number, ppid: number }
    expect(leader).toBeDefined()
    expect(record.ppid, 'the dev server is not the process the command started: a package manager is between').not.toBe(leader)
    expect(record.pid).not.toBe(leader)
    expect(await listens(dev)).toBe(true)
    expect(await started.stop()).toBe(0)
    await seen.gone()
    expect(await listens(dev)).toBe(false)
    await bindAndRelease(started.port as number)
  }, 120_000)

  it('ends what ignores the request to end once the grace period is over', async () => {
    const { root, seen } = await scripted('--child', '--stubborn')
    const started = await start(root, [], { graceMs: 300 }, { env })
    await started.line((line) => line.startsWith('Web3site ready'))
    await seen.connected(2)
    expect(await started.stop()).toBe(0)
    await seen.gone()
  }, 120_000)

  it('exits with the dev server\'s own code when the script ends by itself, and ends what it left running', async () => {
    const { root, dev, seen } = await scripted('--child')
    const started = await start(root, [], {}, { env })
    await started.line((line) => line.startsWith('Web3site ready'))
    await seen.connected(2)
    await new Promise<void>((done) => {
      const sent = request({ host: '127.0.0.1', port: dev, path: '/__exit/3', agent: false }, (reply) => { reply.resume(); reply.on('end', () => { done() }); reply.on('error', () => { done() }) })
      sent.on('error', () => { done() })
      sent.end()
    })
    expect(await started.done).toBe(3)
    await seen.gone()
  }, 120_000)
})
