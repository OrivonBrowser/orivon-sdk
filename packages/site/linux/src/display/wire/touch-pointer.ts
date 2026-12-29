// Fingers as a pointer, for a program that takes no touch and for the shell's own title bars and edges: a tap is a
// click, a finger that moves drags with the left button, a long press is the right button, and two fingers scroll.
import type { InputEvent } from '../../seams.js'
import type { Server } from './server.js'

type TouchInput = Extract<InputEvent, { type: 'touch' }>

/** How long a finger rests before it is the right button, and how far it may tremble meanwhile. */
export const LONG_PRESS = 500
const SLOP = 8
const LEFT = 0x110
const RIGHT = 0x111

interface Point { x: number, y: number }

export class TouchPointer {
  private readonly fingers = new Map<number, Point>()
  private first: { id: number, at: Point, time: number } | undefined
  /** `rest`: nothing is pressed yet. `spent`: the gesture is over and the fingers still down do nothing. */
  private mode: 'rest' | 'drag' | 'scroll' | 'spent' = 'rest'
  private timer: ReturnType<typeof setTimeout> | undefined

  private readonly server: Server
  constructor (server: Server) {
    this.server = server
  }

  has (id: number): boolean { return this.fingers.has(id) }
  get busy (): boolean { return this.fingers.size > 0 }

  event (event: TouchInput): void {
    if (event.kind === 'down') this.down(event)
    else if (this.fingers.has(event.id)) {
      if (event.kind === 'move') this.move(event)
      else this.lift(event)
    }
  }

  private pointer (kind: 'move' | 'down' | 'up' | 'cancel', button: number, at: Point, time: number): void {
    this.server.seat.pointer.event({ type: 'pointer', kind, x: at.x, y: at.y, button, time })
  }

  private click (button: number, at: Point, time: number): void {
    this.pointer('down', button, at, time)
    this.pointer('up', button, at, time)
  }

  private down (event: TouchInput): void {
    if (this.fingers.size >= 10) return
    const at = { x: event.x, y: event.y }
    this.fingers.set(event.id, at)
    if (this.fingers.size === 1) {
      this.first = { id: event.id, at, time: event.time }
      this.mode = 'rest'
      this.pointer('move', 0, at, event.time)
      this.timer = setTimeout(() => {
        if (this.mode !== 'rest' || this.first === undefined) return
        this.mode = 'spent'
        this.click(RIGHT, this.first.at, this.first.time + LONG_PRESS)
      }, LONG_PRESS)
    } else if (this.mode === 'rest') {
      this.mode = 'scroll'
      clearTimeout(this.timer)
    }
  }

  private move (event: TouchInput): void {
    const before = this.fingers.get(event.id) as Point
    const at = { x: event.x, y: event.y }
    this.fingers.set(event.id, at)
    const first = this.first
    if (first === undefined) return
    if (this.mode === 'scroll') {
      // The content follows the fingers, their movement shared between them.
      const share = 1 / this.fingers.size
      this.server.seat.pointer.wheel({ type: 'wheel', x: first.at.x, y: first.at.y, dx: (before.x - at.x) * share, dy: (before.y - at.y) * share, steps: false, time: event.time })
      return
    }
    if (event.id !== first.id) return
    if (this.mode === 'rest') {
      if (Math.hypot(at.x - first.at.x, at.y - first.at.y) <= SLOP) return
      clearTimeout(this.timer)
      this.mode = 'drag'
      this.pointer('down', LEFT, first.at, event.time)
    }
    if (this.mode === 'drag') this.pointer('move', 0, at, event.time)
  }

  private lift (event: TouchInput): void {
    this.fingers.delete(event.id)
    const first = this.first
    if (first?.id === event.id) {
      clearTimeout(this.timer)
      if (this.mode === 'rest' && event.kind === 'up') this.click(LEFT, first.at, event.time)
      else if (this.mode === 'drag') this.pointer(event.kind === 'cancel' ? 'cancel' : 'up', LEFT, { x: event.x, y: event.y }, event.time)
      if (this.mode !== 'scroll') this.mode = 'spent'
    }
    if (this.fingers.size === 0) this.first = undefined
  }
}
