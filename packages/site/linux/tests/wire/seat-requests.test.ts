// The seat's and its extensions' requests that end an object or are refused.
import { describe, expect, it } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import * as input from '../../src/display/wire/gen/input.js'
import type { Server } from '../../src/display/wire/index.js'
import { Program, start } from './program.js'
import { window } from './scene.js'

const corner = { x: 368, y: 268 }

async function scene (shell: Server['shell'] = {}): Promise<Awaited<ReturnType<typeof window>> & { server: ReturnType<typeof start>['server'], program: Program, move: () => void, enterSerial: () => number }> {
  const { server } = start({ shell })
  const program = new Program(server)
  const made = await window(program, ['wp_cursor_shape_manager_v1', 'zwp_text_input_manager_v3', 'zwp_pointer_constraints_v1', 'zwp_relative_pointer_manager_v1', 'zwp_pointer_gestures_v1'])
  return {
    ...made,
    server,
    program,
    move: () => { server.input({ type: 'pointer', kind: 'move', x: corner.x + 5, y: corner.y + 5, button: 0, time: 1 }) },
    enterSerial: () => program.of('enter').at(-1)?.args[0] as number,
  }
}

const errors = (program: Program): unknown[][] => program.of('error').map((e) => e.args.slice(0, 2))

describe('releasing a device', () => {
  it('ends its events and is no error', async () => {
    const s = await scene()
    const pointer = s.program.request(s.seat, 'get_pointer', { new: core.wlPointer })
    const keyboard = s.program.request(s.seat, 'get_keyboard', { new: core.wlKeyboard })
    const touch = s.program.request(s.seat, 'get_touch', { new: core.wlTouch })
    for (const id of [pointer, keyboard, touch, s.seat]) s.program.request(id, 'release')
    await s.program.settle()
    s.program.events.length = 0
    s.move()
    s.server.input({ type: 'key', down: true, code: 30, time: 1 })
    s.server.input({ type: 'touch', kind: 'down', id: 1, x: corner.x + 5, y: corner.y + 5, time: 1 })
    await s.program.settle()
    expect(s.program.events.filter((e) => e.name !== 'delete_id')).toEqual([])
  })

  it('and destroying the extensions\' objects and managers is none either', async () => {
    const s = await scene()
    const g = s.globals
    const pointer = s.program.request(s.seat, 'get_pointer', { new: core.wlPointer })
    const device = s.program.request(g.wp_cursor_shape_manager_v1 as number, 'get_pointer', { new: input.wpCursorShapeDeviceV1 }, pointer)
    const text = s.program.request(g.zwp_text_input_manager_v3 as number, 'get_text_input', { new: input.zwpTextInputV3 }, s.seat)
    const relative = s.program.request(g.zwp_relative_pointer_manager_v1 as number, 'get_relative_pointer', { new: input.zwpRelativePointerV1 }, pointer)
    for (const id of [device, text, relative, g.wp_cursor_shape_manager_v1, g.zwp_text_input_manager_v3, g.zwp_relative_pointer_manager_v1, g.zwp_pointer_constraints_v1] as number[]) s.program.request(id, 'destroy')
    s.program.request(g.zwp_pointer_gestures_v1 as number, 'release')
    await s.program.settle()
    s.move()
    await s.program.settle()
    expect(errors(s.program)).toEqual([])
    expect(s.program.of('relative_motion')).toEqual([])
  })
})

describe('a request the protocol forbids', () => {
  it('a cursor shape that does not exist is invalid_shape', async () => {
    const s = await scene()
    const pointer = s.program.request(s.seat, 'get_pointer', { new: core.wlPointer })
    const device = s.program.request(s.globals.wp_cursor_shape_manager_v1 as number, 'get_pointer', { new: input.wpCursorShapeDeviceV1 }, pointer)
    s.program.request(device, 'set_shape', 0, 999)
    await s.program.settle()
    expect(errors(s.program)).toEqual([[device, 1]])
  })

  it('a cursor surface that already is a window is the pointer\'s role error', async () => {
    const s = await scene()
    const pointer = s.program.request(s.seat, 'get_pointer', { new: core.wlPointer })
    s.move()
    await s.program.settle()
    s.program.request(pointer, 'set_cursor', s.enterSerial(), s.surface, 0, 0)
    await s.program.settle()
    expect(errors(s.program)).toEqual([[pointer, 0]])
  })
})

describe('a text field\'s caret', () => {
  it('is told to the page in window coordinates, from the next commit', async () => {
    const carets: unknown[] = []
    const s = await scene({ textInput: (caret) => { carets.push(caret) } })
    s.program.request(s.seat, 'get_keyboard', { new: core.wlKeyboard })
    const text = s.program.request(s.globals.zwp_text_input_manager_v3 as number, 'get_text_input', { new: input.zwpTextInputV3 }, s.seat)
    await s.program.settle()
    s.program.request(text, 'enable')
    s.program.request(text, 'set_cursor_rectangle', 10, 20, 1, 18)
    s.program.request(text, 'commit')
    await s.program.settle()
    expect(carets.at(-1)).toEqual({ x: corner.x + 10, y: corner.y + 20, height: 18 })
    s.program.request(text, 'set_cursor_rectangle', 30, 20, 1, 18)
    await s.program.settle()
    expect(carets.at(-1)).toEqual({ x: corner.x + 10, y: corner.y + 20, height: 18 })
    s.program.request(text, 'commit')
    await s.program.settle()
    expect(carets.at(-1)).toEqual({ x: corner.x + 30, y: corner.y + 20, height: 18 })
    s.program.request(text, 'destroy')
    await s.program.settle()
    expect(carets.at(-1)).toBeUndefined()
  })
})
