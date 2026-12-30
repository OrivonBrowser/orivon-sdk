import { describe, expect, it } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import * as input from '../../src/display/wire/gen/input.js'
import { Program, start } from './program.js'
import { window } from './scene.js'

describe('a named cursor', () => {
  it('is the CSS cursor of the same name, for every shape of the protocol', async () => {
    const said: string[] = []
    const { server } = start({ shell: { cursor: (cursor) => { if ('name' in cursor) said.push(cursor.name) } } })
    const program = new Program(server)
    const scene = await window(program, ['wp_cursor_shape_manager_v1'])
    const pointer = program.request(scene.seat, 'get_pointer', { new: core.wlPointer })
    const device = program.request(scene.globals.wp_cursor_shape_manager_v1 as number, 'get_pointer', { new: input.wpCursorShapeDeviceV1 }, pointer)
    await program.settle()
    server.input({ type: 'pointer', kind: 'move', x: 400, y: 300, button: 0, time: 1 })
    await program.settle()
    const serial = program.of('enter').at(-1)?.args[0] as number
    const shapes = Object.entries(input.wpCursorShapeDeviceV1Shape).filter(([name]) => name !== 'dndAsk' && name !== 'allResize')
    for (const [name, value] of shapes) {
      said.length = 0
      program.request(device, 'set_shape', serial, 1)
      program.request(device, 'set_shape', serial, value)
      await program.settle()
      expect(said.at(-1) ?? 'default').toBe(name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`))
    }
    expect(shapes).toHaveLength(34)
  })
})
