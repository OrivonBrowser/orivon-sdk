// How a dev server's tree is ended where there is no process group: Windows' own `taskkill`, named by its full path under the system
// folder (a bare name is looked for in the current folder first, which is the project's), run when the server is stopped and when this
// process ends for any reason. Nothing here starts a real program for a Windows pid: the program is a record the spec reads.
import { EventEmitter } from 'node:events'
import type { ChildProcess, SpawnOptions } from 'node:child_process'
import { win32 } from 'node:path'
import { describe, expect, it } from 'vitest'
import { startServer } from '../src/dev/server-process.ts'
import { taskkillCommand } from '../src/dev/tree-end.ts'
import type { TreeKiller } from '../src/dev/tree-end.ts'

interface Ran {
  how: 'run' | 'runNow'
  file: string
  args: string[]
}

/** A tree killer that runs nothing and keeps what it was asked, in which way. */
function recording (): { killer: TreeKiller, ran: Ran[] } {
  const ran: Ran[] = []
  return {
    ran,
    killer: {
      run: (file, args) => { ran.push({ how: 'run', file, args }); return Promise.resolve() },
      runNow: (file, args) => { ran.push({ how: 'runNow', file, args }) }
    }
  }
}

/** A process the start never made: it has the pid it is given, and ends when the spec says. */
function stubbed (pid: number): { child: EventEmitter & { pid: number }, spawn: (command: string, options: SpawnOptions) => ChildProcess } {
  const child = Object.assign(new EventEmitter(), { pid })
  return { child, spawn: () => child as unknown as ChildProcess }
}

/** The listener `startServer` put on this process's `exit` while `start` ran. */
function exitHookOf (start: () => void): () => void {
  const before = new Set(process.listeners('exit'))
  start()
  const added = process.listeners('exit').filter((listener) => !before.has(listener))
  expect(added).toHaveLength(1)
  return added[0] as () => void
}

const WINDOWS = { SystemRoot: 'D:\\WINDOWS' }
const TASKKILL = 'D:\\WINDOWS\\System32\\taskkill.exe'

describe('the command line that ends a tree on Windows', () => {
  it('is taskkill.exe in System32 of the system folder, by its full path, with the pid, /T and /F', () => {
    expect(taskkillCommand(4242, WINDOWS)).toEqual({ file: TASKKILL, args: ['/pid', '4242', '/T', '/F'] })
  })

  it('takes the system folder from SystemRoot, else SYSTEMROOT, else windir, and from C:\\Windows when none is a full path with a drive', () => {
    expect(taskkillCommand(1, { SYSTEMROOT: 'E:\\Win' }).file).toBe('E:\\Win\\System32\\taskkill.exe')
    expect(taskkillCommand(1, { windir: 'F:\\Win\\' }).file).toBe('F:\\Win\\System32\\taskkill.exe')
    expect(taskkillCommand(1, { SystemRoot: 'D:\\A', windir: 'E:\\B' }).file).toBe('D:\\A\\System32\\taskkill.exe')
    for (const env of [{}, { SystemRoot: '' }, { SystemRoot: 'Windows' }, { SystemRoot: '.' }, { SystemRoot: '..\\evil' }, { SystemRoot: '\\Windows' }, { windir: 'evil\\dir' }]) {
      expect(taskkillCommand(1, env).file, JSON.stringify(env)).toBe('C:\\Windows\\System32\\taskkill.exe')
    }
  })

  it('is never a name that the current folder could answer for: a full path whatever the environment holds', () => {
    for (const env of [{}, WINDOWS, { SystemRoot: 'taskkill' }, { SystemRoot: '..' }]) expect(win32.isAbsolute(taskkillCommand(1, env).file)).toBe(true)
  })
})

describe('a dev server started where there is no group to signal', () => {
  it('has its tree ended by taskkill by its full path when it is stopped, once however often it is asked', async () => {
    const stub = stubbed(4242)
    const { killer, ran } = recording()
    const server = startServer({ command: 'x', root: 'C:\\project', env: {}, output: 'inherit', spawn: stub.spawn, killer }, 'win32')
    await server.stop()
    await server.stop()
    const asked = taskkillCommand(4242, process.env)
    expect(ran).toEqual([{ how: 'run', ...asked }])
    expect(win32.isAbsolute(asked.file)).toBe(true)
  })

  it('has its tree ended the same way, without waiting for anything asynchronous, when this process ends for any reason', () => {
    const stub = stubbed(4242)
    const { killer, ran } = recording()
    const hook = exitHookOf(() => { startServer({ command: 'x', root: 'C:\\project', env: {}, output: 'inherit', spawn: stub.spawn, killer }, 'win32') })
    expect(ran).toEqual([])
    hook()
    expect(ran).toEqual([{ how: 'runNow', ...taskkillCommand(4242, process.env) }])
    process.off('exit', hook)
  })

  it('stops listening for the end of this process once it has been stopped', async () => {
    const stub = stubbed(4242)
    const { killer } = recording()
    let server: ReturnType<typeof startServer> | undefined
    const hook = exitHookOf(() => { server = startServer({ command: 'x', root: 'C:\\project', env: {}, output: 'inherit', spawn: stub.spawn, killer }, 'win32') })
    await server?.stop()
    expect(process.listeners('exit')).not.toContain(hook)
  })

  it('does not end a tree by the pid of a process that has already ended, which the system may have given to another', async () => {
    const stub = stubbed(4242)
    const { killer, ran } = recording()
    let server: ReturnType<typeof startServer> | undefined
    const hook = exitHookOf(() => { server = startServer({ command: 'x', root: 'C:\\project', env: {}, output: 'inherit', spawn: stub.spawn, killer }, 'win32') })
    stub.child.emit('exit', 0, null)
    hook()
    await server?.stop()
    expect(ran).toEqual([])
    process.off('exit', hook)
  })

  it.skipIf(process.platform === 'win32')('runs no program to end a tree where there is a group: it is signalled, and a real group ends with nothing run', async () => {
    const { killer, ran } = recording()
    const server = startServer({ command: `"${process.execPath}" -e "setTimeout(() => {}, 60000)"`, root: process.cwd(), env: { PATH: process.env.PATH ?? '' }, output: 'inherit', killer, graceMs: 5000 }, 'linux')
    await server.stop()
    await server.ended
    expect(ran).toEqual([])
  })
})
