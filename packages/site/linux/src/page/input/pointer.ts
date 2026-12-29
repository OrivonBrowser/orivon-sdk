// Mouse, pen, wheel and touch on the canvas, in window units (CSS pixels of the canvas).

import type { InputEvent } from '../../seams.js'
import { evdevButton } from './evdev.js'
import { time } from './keyboard.js'
import type { ModifierSource } from './modifiers.js'

export interface PointerOptions {
  canvas: HTMLCanvasElement
  send: (event: InputEvent) => void
  modifiers: (event: ModifierSource) => void
  /** A press on the canvas: the place to take the focus and to spend the person's gesture. */
  pressed: () => void
}

/** A notched wheel moves in multiples of 120 legacy units; a touchpad does not. */
export function wheelOf (event: { deltaX: number, deltaY: number, deltaMode: number, wheelDeltaX?: number, wheelDeltaY?: number }): { dx: number, dy: number, steps: boolean } {
  const { deltaX, deltaY, deltaMode } = event
  const legacy = [event.wheelDeltaX ?? 0, event.wheelDeltaY ?? 0]
  if (deltaMode === 0 && legacy.some((v) => v !== 0) && legacy.every((v) => v % 120 === 0)) return { dx: -(legacy[0] ?? 0) / 120, dy: -(legacy[1] ?? 0) / 120, steps: true }
  if (deltaMode === 1) return { dx: deltaX / 3, dy: deltaY / 3, steps: true }
  if (deltaMode === 2) return { dx: deltaX, dy: deltaY, steps: true }
  return { dx: deltaX, dy: deltaY, steps: false }
}

export function listenPointer ({ canvas, send, modifiers, pressed }: PointerOptions, signal: AbortSignal): { releaseAll: (stamp: number) => void } {
  const buttons = new Set<number>()
  const touches = new Set<number>()
  let at = { x: 0, y: 0 }
  // A locked pointer has no place: its movement is added to the last one.
  const locked = (): boolean => canvas.ownerDocument.pointerLockElement === canvas
  const place = (event: { clientX: number, clientY: number }): { x: number, y: number } => {
    const box = canvas.getBoundingClientRect()
    return { x: event.clientX - box.left - canvas.clientLeft, y: event.clientY - box.top - canvas.clientTop }
  }
  const listen = <K extends keyof HTMLElementEventMap>(type: K, run: (event: HTMLElementEventMap[K]) => void, passive = false): void => {
    canvas.addEventListener(type, run, { signal, passive })
  }
  const pointer = (kind: 'move' | 'down' | 'up' | 'leave' | 'cancel', button: number, stamp: number): void => {
    send({ type: 'pointer', kind, ...at, button, time: time(stamp) })
  }
  const touch = (kind: 'down' | 'move' | 'up' | 'cancel', event: PointerEvent): void => {
    send({ type: 'touch', kind, id: event.pointerId, ...place(event), time: time(event.timeStamp) })
  }
  // One event tells of one button: `down` and `up` for the first and last, a `move` with `button` set for the ones between.
  const settle = (event: PointerEvent): void => {
    const code = evdevButton(event.button)
    if (code === undefined) return
    const held = event.type === 'pointerdown' || (event.type !== 'pointerup' && (event.buttons & ([1, 4, 2, 8, 16][event.button] as number)) !== 0)
    if (held === buttons.has(code)) return
    if (held) buttons.add(code)
    else buttons.delete(code)
    pointer(held ? 'down' : 'up', code, event.timeStamp)
  }
  const move = (event: PointerEvent): void => {
    at = locked() ? { x: at.x + (event.type === 'pointermove' ? event.movementX : 0), y: at.y + (event.type === 'pointermove' ? event.movementY : 0) } : place(event)
    modifiers(event)
    pointer('move', 0, event.timeStamp)
    settle(event)
  }

  listen('pointerdown', (event) => {
    pressed()
    try { canvas.setPointerCapture(event.pointerId) } catch { /* a synthetic pointer */ }
    if (event.pointerType === 'touch') { touches.add(event.pointerId); touch('down', event); return }
    move(event)
  })
  listen('pointermove', (event) => {
    if (event.pointerType === 'touch') { if (touches.has(event.pointerId)) touch('move', event); return }
    move(event)
  })
  listen('pointerup', (event) => {
    if (event.pointerType === 'touch') { if (touches.delete(event.pointerId)) touch('up', event); return }
    move(event)
  })
  listen('pointercancel', (event) => {
    if (event.pointerType === 'touch') { if (touches.delete(event.pointerId)) touch('cancel', event); return }
    releaseAll(event.timeStamp)
  })
  listen('pointerleave', (event) => { if (event.pointerType !== 'touch' && buttons.size === 0) pointer('leave', 0, event.timeStamp) })
  listen('wheel', (event) => {
    event.preventDefault()
    if (!locked()) at = place(event)
    modifiers(event)
    send({ type: 'wheel', ...at, ...wheelOf(event as WheelEvent & { wheelDeltaX?: number, wheelDeltaY?: number }), time: time(event.timeStamp) })
  })
  listen('contextmenu', (event) => { event.preventDefault() })
  // Here and not on pointerdown: a second button held sends no pointerdown, and its mousedown would take the focus, select
  // or scroll. Cancelling pointerdown would suppress this event.
  listen('mousedown', (event) => { event.preventDefault() })

  // The person left, or the browser took the pointer away: the buttons are up, and nothing was dropped or clicked.
  function releaseAll (stamp: number): void {
    for (const code of buttons) pointer('cancel', code, stamp)
    buttons.clear()
  }
  return { releaseAll }
}
