// A browser's gamepad as an evdev device. One with the W3C's `standard` mapping is described as the pad its layout is
// drawn from, an Xbox 360 one as Linux's xpad has it, so that every program that knows that pad knows this one. Any other
// keeps its own buttons and axes in their order.

export interface PadLike {
  readonly id: string
  readonly mapping: string
  readonly buttons: readonly { readonly pressed: boolean, readonly value: number }[]
  readonly axes: readonly number[]
}

export interface Axis { code: number, min: number, max: number, fuzz?: number, flat?: number }

export interface Description {
  name: string, bustype: number, vendor: number, product: number, version: number
  keys: number[], axes: Axis[], forceFeedback: number[]
}

export interface PadModel {
  describe: Description
  /** What the device reads now: [type, code] as one number to the value. */
  read (pad: PadLike): Map<number, number>
}

const EV_KEY = 1
const EV_ABS = 3
const BUS_USB = 3
const FF_RUMBLE = 0x50
const FF_GAIN = 0x60
const HAT_X = 0x10
const HAT_Y = 0x11
const MOST_BUTTONS = 56
const MOST_AXES = 16

export const slotOf = (type: number, code: number): number => type * 0x10000 + code

const stick = (value: number): number => Math.round(value < 0 ? value * 32768 : value * 32767) || 0
const clamp = (value: number): number => Math.min(1, Math.max(-1, Number.isFinite(value) ? value : 0))

/** The `standard` mapping's buttons that are keys, by index; 6 and 7 are the triggers and 12 to 15 the cross. */
const KEYS: ReadonlyMap<number, number> = new Map([[0, 0x130], [1, 0x131], [2, 0x133], [3, 0x134], [4, 0x136], [5, 0x137], [8, 0x13a], [9, 0x13b], [10, 0x13d], [11, 0x13e], [16, 0x13c]])

const sticks: Axis[] = [0, 1, 3, 4].map((code) => ({ code, min: -32768, max: 32767, fuzz: 16, flat: 128 }))

const xbox: PadModel = {
  describe: {
    name: 'Microsoft X-Box 360 pad', bustype: BUS_USB, vendor: 0x045e, product: 0x028e, version: 0x0114,
    keys: [...KEYS.values()].sort((a, b) => a - b),
    axes: [...sticks, { code: 2, min: 0, max: 255 }, { code: 5, min: 0, max: 255 }, { code: HAT_X, min: -1, max: 1 }, { code: HAT_Y, min: -1, max: 1 }],
    forceFeedback: [FF_RUMBLE, FF_GAIN]
  },
  read (pad) {
    const values = new Map<number, number>()
    const pressed = (index: number): number => pad.buttons[index]?.pressed === true ? 1 : 0
    for (const [index, code] of KEYS) values.set(slotOf(EV_KEY, code), pressed(index))
    ;[0, 1, 3, 4].forEach((code, index) => values.set(slotOf(EV_ABS, code), stick(clamp(pad.axes[index] ?? 0))))
    for (const [index, code] of [[6, 2], [7, 5]] as const) values.set(slotOf(EV_ABS, code), Math.round(Math.max(0, clamp(pad.buttons[index]?.value ?? 0)) * 255))
    values.set(slotOf(EV_ABS, HAT_X), pressed(15) - pressed(14))
    values.set(slotOf(EV_ABS, HAT_Y), pressed(13) - pressed(12))
    return values
  }
}

/** Chrome writes `Name (... Vendor: 046d Product: c216)`, Firefox `046d-c216-Name`. */
export function identity (id: string): { name: string, vendor: number, product: number } {
  const chrome = /\(.*?Vendor:\s*([0-9a-f]{4})\s+Product:\s*([0-9a-f]{4})\)/i.exec(id)
  const firefox = /^([0-9a-f]{1,4})-([0-9a-f]{1,4})-/i.exec(id)
  const found = chrome ?? firefox
  const name = id.replace(chrome?.[0] ?? firefox?.[0] ?? '', '').trim().replace(/\0/g, '').slice(0, 127)
  return { name: name === '' ? 'Gamepad' : name, vendor: parseInt(found?.[1] ?? '0', 16), product: parseInt(found?.[2] ?? '0', 16) }
}

function plain (pad: PadLike): PadModel {
  // BTN_JOYSTICK's sixteen, then BTN_TRIGGER_HAPPY's.
  const keys = Array.from({ length: Math.min(pad.buttons.length, MOST_BUTTONS) }, (_, index) => index < 16 ? 0x120 + index : 0x2c0 + index - 16)
  const axes = Array.from({ length: Math.min(pad.axes.length, MOST_AXES) }, (_, index) => index)
  return {
    describe: {
      ...identity(pad.id), bustype: BUS_USB, version: 1, keys,
      axes: axes.map((code) => ({ code, min: -32768, max: 32767, fuzz: 16, flat: 128 })),
      forceFeedback: [FF_RUMBLE, FF_GAIN]
    },
    read (now) {
      const values = new Map<number, number>()
      keys.forEach((code, index) => values.set(slotOf(EV_KEY, code), now.buttons[index]?.pressed === true ? 1 : 0))
      for (const code of axes) values.set(slotOf(EV_ABS, code), stick(clamp(now.axes[code] ?? 0)))
      return values
    }
  }
}

export const modelOf = (pad: PadLike): PadModel => pad.mapping === 'standard' ? xbox : plain(pad)

/** What differs from `before`, as the report's [type, code, value] in a row; `before` is left holding what was told. */
export function changes (before: Map<number, number>, now: ReadonlyMap<number, number>): Int32Array | undefined {
  const events: number[] = []
  for (const [slot, value] of now) {
    if ((before.get(slot) ?? 0) === value) continue
    before.set(slot, value)
    events.push(Math.floor(slot / 0x10000), slot % 0x10000, value)
  }
  return events.length === 0 ? undefined : Int32Array.from(events)
}

/** The report that lets go of every button held in `before`, or undefined with none. */
export function released (before: Map<number, number>): Int32Array | undefined {
  const up = new Map([...before].filter(([slot, value]) => Math.floor(slot / 0x10000) === EV_KEY && value !== 0).map(([slot]) => [slot, 0]))
  return changes(before, up)
}
