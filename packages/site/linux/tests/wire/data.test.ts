// The data device as Weston answers it: the errors of a source and an offer, and how a drop ends.
import { describe, expect, it } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import { Program, start } from './program.js'
import { window } from './scene.js'

type Kind = 'move' | 'down' | 'up'
const at = (kind: Kind, x: number, y: number): Parameters<ReturnType<typeof start>['server']['input']>[0] =>
  ({ type: 'pointer', kind, x, y, button: kind === 'move' ? 0 : 0x110, time: 1 })

async function begin () {
  const { server } = start()
  const program = new Program(server)
  const scene = await window(program, ['wl_data_device_manager'])
  const manager = scene.globals.wl_data_device_manager as number
  program.request(scene.seat, 'get_pointer', { new: core.wlPointer })
  const device = program.request(manager, 'get_data_device', { new: core.wlDataDevice }, scene.seat)
  const source = program.request(manager, 'create_data_source', { new: core.wlDataSource })
  program.request(source, 'offer', 'text/plain')
  await program.settle()
  return { server, program, scene, device, source }
}
type Started = Awaited<ReturnType<typeof begin>>

/** A drag from the window onto itself, taken with `copy`; returns the offer. */
async function dragging ({ server, program, scene, device, source }: Started): Promise<number> {
  server.input(at('move', 390, 290)); server.input(at('down', 390, 290))
  await program.settle()
  program.request(source, 'set_actions', 1)
  program.request(device, 'start_drag', source, scene.surface, null, program.of('button')[0]?.args[0] as number)
  await program.settle()
  server.input(at('move', 392, 292))
  await program.settle()
  const offer = program.of('data_offer').at(-1)?.args[0] as number
  program.request(offer, 'set_actions', 1, 1)
  program.request(offer, 'accept', 1, 'text/plain')
  await program.settle()
  return offer
}

const errors = (program: Program): unknown[] => program.of('error').map((event) => event.args[1])

describe('a source', () => {
  it('is refused actions it may not have, and as a selection once it has some', async () => {
    const mask = await begin()
    mask.program.request(mask.source, 'set_actions', 8)
    await mask.program.settle()
    expect(errors(mask.program)).toEqual([0])
    const twice = await begin()
    twice.program.request(twice.source, 'set_actions', 1)
    twice.program.request(twice.source, 'set_actions', 2)
    await twice.program.settle()
    expect(errors(twice.program)).toEqual([0])
    const selection = await begin()
    selection.program.request(selection.source, 'set_actions', 1)
    selection.program.request(selection.device, 'set_selection', selection.source, 1)
    await selection.program.settle()
    expect(errors(selection.program)).toEqual([1])
  })
})

describe('the offer of a selection', () => {
  it('is no drag to finish, and takes no action mask out of range', async () => {
    for (const [request, args, code] of [['finish', [], 0], ['set_actions', [16, 0], 1]] as const) {
      const { program, device, source } = await begin()
      program.request(device, 'set_selection', source, 1)
      await program.settle()
      program.request(program.of('selection').at(-1)?.args[0] as number, request, ...args)
      await program.settle()
      expect(errors(program)).toEqual([code])
    }
  })
})

describe('a drop', () => {
  it('is followed by a leave', async () => {
    const at_ = await begin()
    await dragging(at_)
    at_.server.input(at('up', 392, 292))
    await at_.program.settle()
    const names = at_.program.events.map((event) => event.name)
    expect(names.indexOf('leave', names.indexOf('drop'))).toBeGreaterThan(names.indexOf('drop'))
  })

  it('that the target gives up unfinished cancels the source', async () => {
    const at_ = await begin()
    const offer = await dragging(at_)
    at_.server.input(at('up', 392, 292))
    await at_.program.settle()
    expect(at_.program.of('cancelled')).toEqual([])
    at_.program.request(offer, 'destroy')
    await at_.program.settle()
    expect(at_.program.of('cancelled').map((event) => event.id)).toEqual([at_.source])
  })

  it('is not cancelled while the offer of the program\'s other data device is still there', async () => {
    const at_ = await begin()
    at_.program.request(at_.scene.globals.wl_data_device_manager as number, 'get_data_device', { new: core.wlDataDevice }, at_.scene.seat)
    await dragging(at_)
    const offers = at_.program.of('data_offer').map((event) => event.args[0] as number)
    expect(offers).toHaveLength(2)
    at_.server.input(at('up', 392, 292))
    await at_.program.settle()
    at_.program.request(offers[0] as number, 'destroy')
    await at_.program.settle()
    expect(at_.program.of('cancelled')).toEqual([])
    at_.program.request(offers[1] as number, 'destroy')
    await at_.program.settle()
    expect(at_.program.of('cancelled')).toHaveLength(1)
  })

  it('moves with a Shift that was held before the drag began', async () => {
    const started = await begin()
    const { server, program, scene, device, source } = started
    server.input({ type: 'modifiers', depressed: 1, latched: 0, locked: 0, group: 0 })
    server.input(at('move', 390, 290)); server.input(at('down', 390, 290))
    await program.settle()
    program.request(source, 'set_actions', 3)
    program.request(device, 'start_drag', source, scene.surface, null, program.of('button')[0]?.args[0] as number)
    await program.settle()
    server.input(at('move', 392, 292))
    await program.settle()
    program.request(program.of('data_offer').at(-1)?.args[0] as number, 'set_actions', 3, 1)
    await program.settle()
    expect(program.of('action').filter((event) => event.id === source).at(-1)?.args[0]).toBe(2)
  })

  it('is finished only after it, and prefers one action of those it takes', async () => {
    const early = await begin()
    early.program.request(await dragging(early), 'finish')
    await early.program.settle()
    expect(errors(early.program)).toEqual([0])
    const two = await begin()
    two.program.request(await dragging(two), 'set_actions', 1, 2)
    await two.program.settle()
    expect(errors(two.program)).toEqual([2])
  })

  it('moves with Shift and copies with Control, where both sides can', async () => {
    const started = await begin()
    const { server, program, scene, device, source } = started
    server.input(at('move', 390, 290)); server.input(at('down', 390, 290))
    await program.settle()
    program.request(source, 'set_actions', 3)
    program.request(device, 'start_drag', source, scene.surface, null, program.of('button')[0]?.args[0] as number)
    await program.settle()
    server.input(at('move', 392, 292))
    await program.settle()
    const offer = program.of('data_offer').at(-1)?.args[0] as number
    program.request(offer, 'set_actions', 3, 1)
    await program.settle()
    const held = async (depressed: number): Promise<unknown> => {
      server.input({ type: 'modifiers', depressed, latched: 0, locked: 0, group: 0 })
      await program.settle()
      return program.of('action').filter((event) => event.id === source).at(-1)?.args[0]
    }
    expect([await held(1), await held(4), await held(0)]).toEqual([2, 1, 1])
  })
})

describe('a drag', () => {
  it('takes no source that was the selection, and no window as its icon', async () => {
    for (const icon of [false, true]) {
      const { server, program, scene, device, source } = await begin()
      if (!icon) program.request(device, 'set_selection', source, 1)
      server.input(at('move', 390, 290)); server.input(at('down', 390, 290))
      await program.settle()
      program.request(device, 'start_drag', source, scene.surface, icon ? scene.surface : null, program.of('button')[0]?.args[0] as number)
      await program.settle()
      expect(errors(program)).toEqual([icon ? 0 : 1])
    }
  })
})
