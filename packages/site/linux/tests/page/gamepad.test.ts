// The browser's gamepads as input devices: the description, what a report holds, when pads are read, and rumble.

import { describe, expect, it } from 'vitest'
import { gamepads, type GamepadSource, type Pad } from '../../src/page/input/gamepad.js'
import { changes, identity, modelOf, released, slotOf } from '../../src/page/input/gamepad-map.js'

const button = (value = 0): { pressed: boolean, value: number } => ({ pressed: value > 0.5, value })
const pad = (over: Partial<Pad> = {}): Pad => ({ id: 'Pad (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', index: 0, mapping: 'standard', buttons: Array.from({ length: 17 }, () => button()), axes: [0, 0, 0, 0], ...over })

const turn = async (): Promise<void> => { await new Promise((resolve) => setTimeout(resolve, 20)) }

function source (): GamepadSource & { pads: (Pad | null)[], frames: (() => void)[], reads: number, fire: (type: string, gamepad: Pad) => void } {
  const run = new Map<string, (event: { gamepad: Pad }) => void>()
  const made = {
    pads: [] as (Pad | null)[],
    frames: [] as (() => void)[],
    reads: 0,
    addEventListener: (type: string, listener: (event: { gamepad: Pad }) => void) => { run.set(type, listener) },
    read: () => { made.reads++; return made.pads },
    frame: (callback: () => void) => made.frames.push(callback),
    cancel: () => {},
    fire: (type: string, gamepad: Pad) => { run.get(type)?.({ gamepad }) }
  }
  return made
}

describe('a gamepad as a device', () => {
  it('is an Xbox 360 pad where its mapping is standard', () => {
    const model = modelOf(pad())
    expect(model.describe).toMatchObject({ name: 'Microsoft X-Box 360 pad', vendor: 0x045e, product: 0x028e })
    const buttons = Array.from({ length: 17 }, (_, i) => button(i === 0 || i === 6 || i === 14 ? 1 : 0))
    const values = model.read(pad({ buttons, axes: [-1, 1, 0.5, 0] }))
    expect(values.get(slotOf(1, 0x130))).toBe(1)
    expect(values.get(slotOf(3, 0))).toBe(-32768)
    expect(values.get(slotOf(3, 1))).toBe(32767)
    expect(values.get(slotOf(3, 3))).toBe(16384)
    expect(values.get(slotOf(3, 2))).toBe(255)
    expect(values.get(slotOf(3, 0x10))).toBe(-1)
  })

  it('keeps its own buttons and axes, and its ids, where it is not', () => {
    const model = modelOf(pad({ mapping: '', id: '046d-c216-Logitech Dual Action', buttons: Array.from({ length: 18 }, () => button()), axes: [0, 0] }))
    expect(model.describe).toMatchObject({ name: 'Logitech Dual Action', vendor: 0x046d, product: 0xc216 })
    expect(model.describe.keys.slice(15)).toEqual([0x12f, 0x2c0, 0x2c1])
    expect(identity('Some (thing)')).toEqual({ name: 'Some (thing)', vendor: 0, product: 0 })
  })

  it('tells only what changed', () => {
    const told = new Map<number, number>()
    const model = modelOf(pad())
    expect(changes(told, model.read(pad()))).toBeUndefined()
    const buttons = pad().buttons.map((one, i) => i === 1 ? button(1) : one)
    expect([...changes(told, model.read(pad({ buttons })))!]).toEqual([1, 0x131, 1])
    expect(changes(told, model.read(pad({ buttons })))).toBeUndefined()
    expect([...changes(told, model.read(pad()))!]).toEqual([1, 0x131, 0])
  })
})

describe('gamepads', () => {
  it('are read once a frame only while a program holds one open, and rumble', async () => {
    const from = source()
    const controller = new AbortController()
    const pads = gamepads(controller.signal, from)
    const first = pads.devices(1)
    expect(first).toHaveLength(4)
    expect(first[0]?.describe).toBeUndefined()
    const seen: any[] = []
    first[0]!.port.onmessage = ({ data }) => { seen.push(data) }
    const played: unknown[] = []
    const one = pad({ vibrationActuator: { playEffect: async (_, params) => { played.push(params) }, reset: async () => { played.push('reset') } } })
    from.pads = [one]
    from.fire('gamepadconnected', one)
    await turn()
    expect(seen.map((m) => m.type)).toEqual(['add'])
    expect(from.frames).toHaveLength(0)
    expect(from.reads).toBe(0)

    first[0]!.port.postMessage({ type: 'open' })
    await turn()
    expect(from.frames).toHaveLength(1)
    from.pads = [{ ...one, buttons: one.buttons.map((b, i) => i === 0 ? button(1) : b) }]
    from.frames.shift()!()
    await turn()
    expect([...seen[1].events]).toEqual([1, 0x130, 1])

    first[0]!.port.postMessage({ type: 'rumble', effect: 0, strong: 0xffff, weak: 0, length: 200, delay: 0 })
    first[0]!.port.postMessage({ type: 'play', effect: 0, count: 1 })
    first[0]!.port.postMessage({ type: 'play', effect: 0, count: 0 })
    await turn()
    expect(played).toEqual([{ startDelay: 0, duration: 200, strongMagnitude: 1, weakMagnitude: 0 }, 'reset'])

    // A program that starts now is told at once of the pad that is there.
    expect(pads.devices(2)[0]?.describe?.name).toBe('Microsoft X-Box 360 pad')

    first[0]!.port.postMessage({ type: 'close' })
    await turn()
    from.frames.shift()!()
    expect(from.frames).toHaveLength(0)
    from.fire('gamepaddisconnected', one)
    await turn()
    expect(seen.at(-1)).toEqual({ type: 'remove' })
    pads.close()
    controller.abort()
  })
})

describe('a pad unplugged while held', () => {
  it('lets its buttons go first, and says nothing of its sticks', () => {
    const told = new Map<number, number>()
    changes(told, modelOf(pad()).read(pad({ buttons: pad().buttons.map((one, i) => i === 2 ? button(1) : one), axes: [1, 0, 0, 0] })))
    expect([...released(told)!]).toEqual([1, 0x133, 0])
    expect(released(told)).toBeUndefined()
  })
})
