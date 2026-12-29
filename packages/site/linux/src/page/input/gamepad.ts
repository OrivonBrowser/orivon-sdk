// The person's gamepads, fed to each program as the input devices `/dev/input/event0` to `event3` (and `js0` to `js3`).
// The browser names a pad only once the person has pressed a button of it, and nothing asks it before. Pads are read once
// a frame, only while a program holds one open, and only what changed crosses.

import { changes, modelOf, released, type PadLike, type PadModel } from './gamepad-map.js'

export const PADS = 4
/** The longest one rumble is asked for; the browser's own most. */
const RUMBLE_MOST = 5000

export interface Pad extends PadLike {
  readonly index: number
  readonly vibrationActuator?: { playEffect (type: 'dual-rumble', params: Record<string, number>): Promise<unknown>, reset (): Promise<unknown> } | null
}

export interface GamepadSource {
  addEventListener (type: 'gamepadconnected' | 'gamepaddisconnected', run: (event: { gamepad: Pad }) => void, options: { signal: AbortSignal }): void
  read (): readonly (Pad | null)[]
  frame (run: () => void): number
  cancel (frame: number): void
}

export interface Device { path: string, joydev: string, port: MessagePort, describe?: PadModel['describe'] }

export interface Gamepads {
  /** The devices of a program that starts. */
  devices (program: number): Device[]
  ended (program: number): void
  close (): void
}

interface Effect { strong: number, weak: number, length: number, delay: number }

interface Link {
  slot: number
  port: MessagePort
  open: boolean
  sent: Map<number, number>
  effects: Map<number, Effect>
  gain: number
}

const browser = (): GamepadSource => ({
  addEventListener: (type, run, options) => { window.addEventListener(type, run as unknown as EventListener, options) },
  read: () => navigator.getGamepads() as unknown as (Pad | null)[],
  frame: (run) => requestAnimationFrame(run),
  cancel: (frame) => { cancelAnimationFrame(frame) }
})

export function gamepads (signal: AbortSignal, source: GamepadSource = browser()): Gamepads {
  const there = new Map<number, PadModel>()
  const programs = new Map<number, Link[]>()
  let frame: number | undefined

  const links = function * (): Generator<Link> { for (const list of programs.values()) yield * list }
  const wanted = (): boolean => [...links()].some((link) => link.open && there.has(link.slot))

  const poll = (): void => {
    frame = undefined
    if (signal.aborted || !wanted()) return
    const pads = source.read()
    for (const link of links()) {
      const pad = pads[link.slot]
      const model = there.get(link.slot)
      if (!link.open || pad === null || pad === undefined || model === undefined) continue
      const events = changes(link.sent, model.read(pad))
      if (events !== undefined) link.port.postMessage({ type: 'report', events }, [events.buffer as ArrayBuffer])
    }
    start()
  }
  function start (): void {
    if (frame === undefined && !signal.aborted && wanted()) frame = source.frame(poll)
  }

  const rumble = (link: Link, id: number, count: number): void => {
    const actuator = source.read()[link.slot]?.vibrationActuator
    if (actuator === null || actuator === undefined) return
    const effect = link.effects.get(id)
    const done = count === 0 || effect === undefined || (effect.strong === 0 && effect.weak === 0)
    const scale = link.gain / 0xffff / 0xffff
    // A refusal (a pad without motors, a hidden page) is not the program's concern.
    void (done
      ? actuator.reset()
      : actuator.playEffect('dual-rumble', {
        startDelay: effect.delay,
        duration: Math.min(effect.length === 0 ? RUMBLE_MOST : effect.length * count, RUMBLE_MOST),
        strongMagnitude: effect.strong * scale,
        weakMagnitude: effect.weak * scale
      })).catch(() => {})
  }

  const hear = (link: Link, data: { type: string, effect?: number, count?: number, gain?: number } & Partial<Effect>): void => {
    if (data.type === 'open') { link.open = true; link.sent.clear(); start() }
    else if (data.type === 'close') link.open = false
    else if (data.type === 'rumble') link.effects.set(data.effect ?? 0, { strong: data.strong ?? 0, weak: data.weak ?? 0, length: data.length ?? 0, delay: data.delay ?? 0 })
    else if (data.type === 'play') rumble(link, data.effect ?? 0, data.count ?? 0)
    else if (data.type === 'gain') link.gain = data.gain ?? 0xffff
  }

  source.addEventListener('gamepadconnected', ({ gamepad }) => {
    if (gamepad.index >= PADS) return
    const model = modelOf(gamepad)
    there.set(gamepad.index, model)
    for (const link of links()) {
      if (link.slot !== gamepad.index) continue
      link.sent.clear()
      link.port.postMessage({ type: 'add', describe: model.describe })
    }
    start()
  }, { signal })
  source.addEventListener('gamepaddisconnected', ({ gamepad }) => {
    if (!there.delete(gamepad.index)) return
    for (const link of links()) {
      if (link.slot !== gamepad.index) continue
      // As Linux does when a device goes away: its held buttons are released first.
      const up = link.open ? released(link.sent) : undefined
      if (up !== undefined) link.port.postMessage({ type: 'report', events: up }, [up.buffer as ArrayBuffer])
      link.port.postMessage({ type: 'remove' })
    }
  }, { signal })

  return {
    devices (program) {
      const made: Link[] = []
      const devices = Array.from({ length: PADS }, (_, slot): Device => {
        const { port1, port2 } = new MessageChannel()
        const link: Link = { slot, port: port1, open: false, sent: new Map(), effects: new Map(), gain: 0xffff }
        port1.onmessage = ({ data }) => { hear(link, data) }
        made.push(link)
        const model = there.get(slot)
        return { path: `/dev/input/event${slot}`, joydev: `/dev/input/js${slot}`, port: port2, ...(model === undefined ? {} : { describe: model.describe }) }
      })
      programs.set(program, made)
      return devices
    },
    ended (program) {
      for (const link of programs.get(program) ?? []) link.port.close()
      programs.delete(program)
    },
    close () {
      for (const program of [...programs.keys()]) this.ended(program)
      if (frame !== undefined) source.cancel(frame)
    }
  }
}
