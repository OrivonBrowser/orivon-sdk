import { afterEach, describe, expect, it, vi } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import { Program, start } from './program.js'
import { window } from './scene.js'

const press = (code: number): Parameters<ReturnType<typeof start>['server']['input']>[0] => ({ type: 'key', down: true, code, time: 1 })
const lift = (code: number): Parameters<ReturnType<typeof start>['server']['input']>[0] => ({ type: 'key', down: false, code, time: 2 })

async function opened (program: Program): Promise<void> {
  const scene = await window(program, [], 64)
  program.request(scene.seat, 'get_keyboard', { new: core.wlKeyboard })
  await program.settle()
}

describe('keys typed before the first window', () => {
  afterEach(() => { vi.useRealTimers() })

  it('are given to the first window that takes the keyboard, in order', async () => {
    const { server } = start()
    server.input(press(30))
    server.input(lift(30))
    server.input(press(31))
    const program = new Program(server)
    await opened(program)
    expect(program.of('key').map((e) => e.args.slice(2))).toEqual([[30, 1], [30, 0], [31, 1]])
  })

  it('are forgotten after a second', async () => {
    vi.useFakeTimers({ toFake: ['performance'] })
    const { server } = start()
    server.input(press(30))
    vi.advanceTimersByTime(1500)
    server.input(press(31))
    const program = new Program(server)
    await opened(program)
    expect(program.of('key').map((e) => e.args.slice(2))).toEqual([[31, 1]])
  })

  it('are not given to a second window of the page', async () => {
    const { server } = start()
    const first = new Program(server)
    await opened(first)
    const second = new Program(server)
    await opened(second)
    expect(second.of('key')).toEqual([])
  })
})
