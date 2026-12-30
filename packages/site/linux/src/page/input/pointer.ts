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

/** Each button's bit in `PointerEvent.buttons`. */
const HELD: ReadonlyMap<number, number> = new Map([[0x110, 1], [0x111, 2], [0x112, 4], [0x113, 8], [0x114, 16]])

/** A notched wheel moves in multiples of 120 legacy units, one short or over at some display scales; a touchpad does not. */
export function wheelOf (event: { deltaX: number, deltaY: number, deltaMode: number, wheelDeltaX?: number, wheelDeltaY?: number }): { dx: number, dy: number, steps: boolean } {
  const { deltaX, deltaY, deltaMode } = event
  const legacy = [event.wheelDeltaX ?? 0, event.wheelDeltaY ?? 0]
  const notches = legacy.map((v) => Math.round(v / 120))
  if (deltaMode === 0 && notches.some((v) => v !== 0) && legacy.every((v, i) => Math.abs(v - 120 * (notches[i] ?? 0)) <= 1)) return { dx: -(notches[0] ?? 0), dy: -(notches[1] ?? 0), steps: true }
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
    send({ type: 'pointer', kind, ...at, button, time: time(stamp), ...(locked() ? { locked: true } : {}) })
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
    lost(event)
    settle(event)
  }
  // A button let go where the page was not told of it (outside the window, a second button) is missing from `buttons` next.
  const lost = (event: PointerEvent): void => {
    for (const code of buttons) {
      if ((event.buttons & (HELD.get(code) ?? 0)) !== 0) continue
      buttons.delete(code)
      pointer('up', code, event.timeStamp)
    }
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
  // Escape ends a lock in the browser whatever the program asked: the program is told, or it waits for motion for ever.
  let had = false
  canvas.ownerDocument.addEventListener('pointerlockchange', () => {
    if (had && !locked()) send({ type: 'unlocked' })
    had = locked()
  }, { signal })
  listen('contextmenu', (event) => { event.preventDefault() })
  // Here and not on pointerdown: a second button held sends no pointerdown, and its mousedown would take the focus, select
  // or scroll. Cancelling pointerdown would suppress this event.
  listen('mousedown', (event) => { event.preventDefault() })

  // The person left, or the browser took the pointer away: the buttons are up, and nothing was dropped or clicked.
  function releaseAll (stamp: number): void {
    for (const code of buttons) pointer('cancel', code, stamp)
    buttons.clear()
    // A finger still down when the tab goes away is never reported up.
    for (const id of touches) send({ type: 'touch', kind: 'cancel', id, ...at, time: time(stamp) })
    touches.clear()
  }
  if ((canvas.ownerDocument.defaultView?.navigator.maxTouchPoints ?? 0) > 0) send({ type: 'touchscreen' })
  return { releaseAll }
}
