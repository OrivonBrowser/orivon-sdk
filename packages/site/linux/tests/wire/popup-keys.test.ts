// Keys typed while a popup with a grab opens and closes: none goes to a popup its program has already destroyed.
import { describe, expect, it } from 'vitest'
import type { Program } from './program.js'
import { after, completions, lift, press } from './popup.js'

/** The keys a program reads, each with the surface that had the keyboard when it was sent. */
function read (program: Program): [unknown, unknown, unknown][] {
  let focus: unknown
  const keys: [unknown, unknown, unknown][] = []
  for (const event of program.events) {
    // wl_keyboard's enter is the one with a serial, a surface and the keys held.
    if (event.name === 'enter' && event.args.length === 3) focus = event.args[1]
    else if (event.name === 'key') keys.push([focus, event.args[2], event.args[3]])
  }
  return keys.slice(2)
}

describe('a key typed while a popup with a grab closes', () => {
  it('waits for the program, and goes to the window under the popup', async () => {
    const { server, program, parent, close, answer } = await completions()
    server.input(press(18))
    server.input(lift(18))
    await answer()
    close()
    await program.settle()
    expect(read(program)).toEqual([[parent, 18, 1], [parent, 18, 0]])
  })

  it('goes to the popup that stays, once its program answered and was quiet', async () => {
    const { server, program, surface, answer } = await completions()
    server.input(press(18))
    server.input(lift(18))
    await program.settle()
    expect(read(program)).toEqual([])
    await answer()
    await after(60)
    await program.settle()
    expect(read(program)).toEqual([[surface, 18, 1], [surface, 18, 0]])
  })

  it('is not held for a program that answers nothing for longer than two seconds', async () => {
    const { server, program, surface } = await completions()
    server.input(press(18))
    await after(2100)
    await program.settle()
    expect(read(program)).toEqual([[surface, 18, 1]])
  })
})
