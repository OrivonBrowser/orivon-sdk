// How the dev server's shell command is started, as the arguments the system is given: the same shell, folder and `PATH` as `build`,
// input closed, output where it was told, a group of its own where the platform has groups. Ending it is in dev-site-end.test.ts.
import { EventEmitter } from 'node:events'
import type { ChildProcess, SpawnOptions } from 'node:child_process'
import { delimiter, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { startServer, taskkillArgs } from '../src/dev/server-process.ts'

interface Asked {
  command: string
  options: SpawnOptions
}

/** A start that spawns nothing: what it was asked is kept, and the process it returns ends or fails when the spec says. */
function stubbed (): { asked: Asked[], child: EventEmitter, spawn: (command: string, options: SpawnOptions) => ChildProcess } {
  const asked: Asked[] = []
  const child = new EventEmitter()
  return { asked, child, spawn: (command, options) => { asked.push({ command, options }); return child as ChildProcess } }
}

describe('startServer: what the system is asked to start', () => {
  it('starts the command through the shell in the project folder, node_modules/.bin first on the PATH, input closed, output as told, in a group of its own', async () => {
    const stub = stubbed()
    const server = startServer({ command: 'vite --port 5173', root: '/project', env: { PATH: '/usr/bin', KEEP: 'yes' }, output: 7, spawn: stub.spawn }, 'linux')
    expect(stub.asked).toHaveLength(1)
    expect(stub.asked[0]?.command).toBe('vite --port 5173')
    expect(stub.asked[0]?.options).toMatchObject({ cwd: '/project', shell: true, stdio: ['ignore', 7, 7], detached: true })
    expect(stub.asked[0]?.options.env).toEqual({ PATH: `${join('/project', 'node_modules', '.bin')}${delimiter}/usr/bin`, KEEP: 'yes' })
    await server.stop()
  })

  it('passes this process\'s own output through when none is given a place', async () => {
    const stub = stubbed()
    const server = startServer({ command: 'x', root: '/project', env: {}, output: 'inherit', spawn: stub.spawn }, 'linux')
    expect(stub.asked[0]?.options.stdio).toEqual(['ignore', 'inherit', 'inherit'])
    await server.stop()
  })

  it('makes no group on Windows, which has none, and ends the tree with taskkill /T /F', async () => {
    const stub = stubbed()
    const server = startServer({ command: 'x', root: 'C:\\project', env: {}, output: 'inherit', spawn: stub.spawn }, 'win32')
    expect(stub.asked[0]?.options.detached).toBe(false)
    expect(taskkillArgs(4242)).toEqual(['/pid', '4242', '/T', '/F'])
    await server.stop()
  })

  it('says a command the system cannot start has not started, and a command that ended by a signal or with a code, as it ended', async () => {
    const failing = stubbed()
    const one = startServer({ command: 'x', root: '/p', env: {}, output: 'inherit', spawn: failing.spawn }, 'linux')
    failing.child.emit('error', new Error('spawn /bin/sh ENOENT'))
    expect(await one.ended).toEqual({ failed: 'spawn /bin/sh ENOENT' })
    const signalled = stubbed()
    const two = startServer({ command: 'x', root: '/p', env: {}, output: 'inherit', spawn: signalled.spawn }, 'linux')
    signalled.child.emit('exit', null, 'SIGKILL')
    expect(await two.ended).toEqual({ signal: 'SIGKILL' })
    const coded = stubbed()
    const three = startServer({ command: 'x', root: '/p', env: {}, output: 'inherit', spawn: coded.spawn }, 'linux')
    coded.child.emit('exit', 3, null)
    expect(await three.ended).toEqual({ code: 3 })
    await Promise.all([one.stop(), two.stop(), three.stop()])
  })
})
