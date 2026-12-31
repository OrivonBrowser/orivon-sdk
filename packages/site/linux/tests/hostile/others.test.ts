// One program beside another: what it names of the other's, and what frames nobody shows may take of the card.
import { describe, expect, it } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import * as shell from '../../src/display/wire/gen/shell.js'
import { Frames } from '../../src/display/wire/types.js'
import { Program, start } from '../wire/program.js'
import { window } from '../wire/scene.js'

const picture = (width: number, height: number, closed: () => void): ImageBitmap => ({ width, height, close: closed }) as ImageBitmap

describe('frames no commit takes', () => {
  it('hold 64 million pixels of one connection, and its newest whatever its size', () => {
    const frames = new Frames()
    const closed: number[] = []
    const add = (n: number, width: number, height: number): void => { frames.set(2 ** 32 + n, picture(width, height, () => { closed.push(n) })) }
    add(1, 8000, 4000); add(2, 8000, 4000)
    expect(closed).toEqual([])
    add(3, 1, 1)
    expect(closed).toEqual([1])
    add(4, 16384, 16384)
    expect(closed).toEqual([1, 3, 2])
    expect(frames.has(2 ** 32 + 4)).toBe(true)
  })

  it('hold 192 million pixels of all, the oldest going first', () => {
    const frames = new Frames()
    const closed: number[] = []
    for (let high = 1; high <= 6; high++) frames.set(high * 2 ** 32, picture(8000, 4000, () => { closed.push(high) }))
    expect(closed).toEqual([])
    frames.set(7 * 2 ** 32, picture(8000, 4000, () => { closed.push(7) }))
    expect(closed).toEqual([1])
    expect(frames.has(7 * 2 ** 32)).toBe(true)
  })
})

describe('object ids', () => {
  it('are a connection\'s own: another program that names them ends itself alone', async () => {
    const { server, renderer } = start()
    const victim = new Program(server, 1)
    const scene = await window(victim)
    const seen = JSON.stringify(renderer.list)
    for (let id = 2; id < scene.toplevel + 4; id++) {
      const thief = new Program(server, 2)
      // libwayland blames the display, object 1: invalid_object.
      thief.objectAt(id, shell.xdgToplevel)
      thief.request(id, 'set_title', 'mine now')
      thief.request(id, 'destroy')
      await thief.settle()
      expect(thief.of('error')[0]?.args.slice(0, 2), `id ${id}`).toEqual([1, 0])
      expect(thief.closed || thief.sent.some(m => m.type === 'close')).toBe(true)
    }
    expect(JSON.stringify(renderer.list)).toBe(seen)
    const callback = victim.request(1, 'sync', { new: core.wlCallback })
    await victim.settle()
    expect(victim.of('error')).toEqual([])
    expect(victim.of('done').some(e => e.id === callback)).toBe(true)
  })
})
