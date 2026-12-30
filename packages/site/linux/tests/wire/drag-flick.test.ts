// A drag asked for after the pointer has moved and stopped: what is under it is told at once.
import { describe, expect, it } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import { Program, start } from './program.js'
import { window } from './scene.js'

describe('start_drag once the pointer has stopped', () => {
  it('enters the surface under it, and a release drops there', async () => {
    const { server } = start()
    const program = new Program(server)
    const scene = await window(program, ['wl_data_device_manager'])
    const manager = scene.globals.wl_data_device_manager as number
    program.request(scene.seat, 'get_pointer', { new: core.wlPointer })
    const device = program.request(manager, 'get_data_device', { new: core.wlDataDevice }, scene.seat)
    const source = program.request(manager, 'create_data_source', { new: core.wlDataSource })
    program.request(source, 'offer', 'text/plain')
    await program.settle()
    server.input({ type: 'pointer', kind: 'down', x: 390, y: 290, button: 0x110, time: 1 })
    server.input({ type: 'pointer', kind: 'move', x: 395, y: 295, button: 0, time: 2 })
    await program.settle()
    program.request(source, 'set_actions', 1)
    program.request(device, 'start_drag', source, scene.surface, null, program.of('button')[0]?.args[0] as number)
    await program.settle()
    const offer = program.of('data_offer').at(-1)?.args[0] as number
    expect(offer).toBeDefined()
    expect(program.of('motion').length).toBeGreaterThan(1)
    program.request(offer, 'set_actions', 1, 1)
    program.request(offer, 'accept', 1, 'text/plain')
    await program.settle()
    server.input({ type: 'pointer', kind: 'up', x: 395, y: 295, button: 0x110, time: 3 })
    await program.settle()
    expect(program.events.map(e => e.name)).toContain('drop')
  })
})
