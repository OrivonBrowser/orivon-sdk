// Presses, releases, the wheel and drags while a popup with a grab opens and closes: none goes to a popup its program
// has already destroyed, the order stays, and none is eaten by a popup that was never shown.
import { describe, expect, it } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import { Program } from './program.js'
import { window } from './scene.js'
import { type Input, after, completions, lift, press } from './popup.js'

const at = (kind: 'move' | 'down' | 'up', x: number, y: number): Input => ({ type: 'pointer', kind, x, y, button: 0, time: 1 })
const wheel = (x: number, y: number): Input => ({ type: 'wheel', x, y, dx: 0, dy: 1, steps: true, time: 1 })

/** What a program reads of buttons, the wheel and keys, each with the surface it was for. */
function read (program: Program, from = 0): unknown[][] {
  let pointer: unknown, keys: unknown
  const out: unknown[][] = []
  program.events.forEach((event, n) => {
    if (event.name === 'enter' && event.args.length === 4) pointer = event.args[1]
    else if (event.name === 'leave' && event.args.length === 2 && pointer === event.args[1]) pointer = undefined
    else if (event.name === 'enter' && event.args.length === 3) keys = event.args[1]
    if (n < from) return
    if (event.name === 'button') out.push(['button', pointer, event.args[3]])
    else if (event.name === 'axis') out.push(['axis', pointer])
    else if (event.name === 'key') out.push(['key', keys, event.args[2], event.args[3]])
  })
  return out
}

/** The popup is shown and the pointer is over it. */
async function over (): Promise<Awaited<ReturnType<typeof completions>> & { from: number, x: number, y: number }> {
  const scene = await completions()
  await scene.answer()
  const popup = scene.server.windows.all.find(w => w.role === 'popup')
  const x = (popup?.x ?? 0) + 20, y = (popup?.y ?? 0) + 15
  scene.server.input(at('move', x, y))
  await scene.program.settle()
  return { ...scene, from: scene.program.events.length, x, y }
}

describe('the pointer while a popup with a grab closes', () => {
  it('presses and releases on the window under it', async () => {
    const { server, program, parent, close, answer, from, x, y } = await over()
    server.input(at('down', x, y))
    server.input(at('up', x, y))
    await program.settle()
    expect(read(program, from)).toEqual([])
    close()
    await program.settle()
    await answer()
    await after(40)
    await program.settle()
    expect(read(program, from)).toEqual([['button', parent, 1], ['button', parent, 0]])
  })

  it('turns the wheel on the window under it', async () => {
    const { server, program, parent, close, from, x, y } = await over()
    server.input(wheel(x, y))
    close()
    await program.settle()
    await after(0)
    await program.settle()
    expect(read(program, from)).toEqual([['axis', parent]])
  })

  it('keeps the keys between a press and its release in their place', async () => {
    const { server, program, surface, answer, from, x, y } = await over()
    server.input(at('down', x, y))
    server.input(press(18))
    server.input(at('up', x, y))
    for (let n = 0; n < 4; n++) {
      await after(40)
      await answer()
    }
    expect(read(program, from)).toEqual([['button', surface, 1], ['key', surface, 18, 1], ['button', surface, 0]])
  })

  it('waits for a program that is busy for a second while its popup closes, and keeps the order of keys and presses', async () => {
    const { server, program, parent, close, answer, from, x, y } = await over()
    server.input(press(18))
    server.input(at('down', x, y))
    server.input(lift(18))
    server.input(at('up', x, y))
    await after(1000)
    await program.settle()
    expect(read(program, from)).toEqual([])
    close()
    await program.settle()
    await answer()
    await after(40)
    await program.settle()
    expect(read(program, from)).toEqual([['key', parent, 18, 1], ['button', parent, 1], ['key', parent, 18, 0], ['button', parent, 0]])
  })

  it('holds nothing for longer than two seconds', async () => {
    const { server, program, surface, from, x, y } = await over()
    server.input(at('down', x, y))
    server.input(at('up', x, y))
    await after(2100)
    await program.settle()
    expect(read(program, from)).toEqual([['button', surface, 1], ['button', surface, 0]])
  })

  it('does not wait where no popup is left', async () => {
    const { server, program, parent, close, from, x, y } = await over()
    close()
    await program.settle()
    server.input(at('down', x, y))
    await program.settle()
    expect(read(program, from)).toEqual([['button', parent, 1]])
  })
})

describe('a press beside a popup that was asked for', () => {
  it('ends nothing while the popup is not shown', async () => {
    const { server, program, map } = await completions(false)
    server.input(at('down', 500, 500))
    server.input(at('up', 500, 500))
    await program.settle()
    expect(program.of('popup_done')).toEqual([])
    await map()
    server.input(at('down', 500, 500))
    await after(300)
    await program.settle()
    expect(program.of('popup_done')).toHaveLength(1)
  })
})

describe('a popup that grabs and is never shown', () => {
  it('keeps the pointer from no other program', async () => {
    const { server } = await completions(false)
    const other = new Program(server)
    const scene = await window(other)
    other.request(scene.seat, 'get_pointer', { new: core.wlPointer })
    await other.settle()
    const made = server.windows.all.at(-1)
    expect(made?.surface.resource.client).not.toBe(server.windows.all[0]?.surface.resource.client)
    server.input(at('move', (made?.x ?? 0) + 5, (made?.y ?? 0) + 5))
    server.input(at('down', (made?.x ?? 0) + 5, (made?.y ?? 0) + 5))
    server.input(at('up', (made?.x ?? 0) + 5, (made?.y ?? 0) + 5))
    await other.settle()
    expect(other.of('button')).toHaveLength(2)
  })
})

describe('a window that asks for the keyboard while its own menu has it', () => {
  it('gets it when the menu closes', async () => {
    const { server, program, close } = await completions()
    await window(program)
    const dialog = server.windows.all.filter(w => w.role === 'toplevel').at(-1)
    await program.settle()
    close()
    await program.settle()
    expect(server.seat.keyboard.window).toBe(dialog)
  })

  it('and the menu\'s parent gets it where nothing asked', async () => {
    const { server, program, close } = await completions()
    close()
    await program.settle()
    expect(server.seat.keyboard.window).toBe(server.windows.all[0])
  })
})
