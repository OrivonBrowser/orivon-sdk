import { describe, expect, it, vi } from 'vitest'
import { watchSize, whenSized } from '../../src/page/size.js'
import type { Size } from '../../src/page/protocol.js'

/** An element in a window whose scale can change under it, with the one media query the watcher listens to. */
function screen () {
  const listeners: Array<() => void> = []
  const view = {
    devicePixelRatio: 1,
    ResizeObserver: class { observe (): void {} disconnect (): void {} },
    matchMedia: (query: string) => ({
      addEventListener: (_: string, heard: () => void) => { queries.push(query); listeners.push(heard) }
    })
  }
  const queries: string[] = []
  const element = { clientWidth: 640, clientHeight: 480, ownerDocument: { defaultView: view } } as unknown as HTMLElement
  return {
    element,
    queries,
    move (scale: number): void {
      view.devicePixelRatio = scale
      listeners.splice(0).forEach((heard) => { heard() })
    }
  }
}

describe('a window moved between screens of different scale', () => {
  it('is told at every move, at the size it had, and listens for the next', () => {
    const at = screen()
    const told: Size[] = []
    watchSize(at.element, (size) => { told.push(size) }, new AbortController().signal)
    for (const scale of [2, 1.25, 1]) at.move(scale)
    expect(told).toEqual([2, 1.25, 1].map((scale) => ({ width: 640, height: 480, scale })))
    expect(at.queries.at(-1)).toBe('(resolution: 1dppx)')
  })
})

/** An element whose size is set by hand, with a ResizeObserver that hears of it. */
function unplaced () {
  const heard: Array<() => void> = []
  const view = {
    devicePixelRatio: 1, innerWidth: 1, innerHeight: 1,
    ResizeObserver: class { constructor (run: () => void) { heard.push(run) } observe (): void {} disconnect (): void {} },
    matchMedia: () => ({ addEventListener: () => {} })
  }
  const element = { clientWidth: 1, clientHeight: 0, ownerDocument: { defaultView: view } } as unknown as HTMLElement & { clientWidth: number, clientHeight: number }
  return { element, place (width: number, height: number): void { Object.assign(element, { clientWidth: width, clientHeight: height }); heard.forEach((run) => { run() }) } }
}

describe('a page not yet given its size', () => {
  it('starts the display only once it has one', () => {
    const at = unplaced()
    const started: Size[] = []
    const signal = new AbortController().signal
    const size = watchSize(at.element, () => {}, signal)
    whenSized(at.element, size, (first) => { started.push(first) }, signal)
    expect(started).toEqual([])
    at.place(800, 600)
    expect(started).toEqual([{ width: 800, height: 600, scale: 1 }])
  })

  it('starts it in the end where the element stays hidden', () => {
    vi.useFakeTimers()
    const at = unplaced()
    const started: Size[] = []
    const signal = new AbortController().signal
    const size = watchSize(at.element, () => {}, signal)
    whenSized(at.element, size, (first) => { started.push(first) }, signal)
    vi.advanceTimersByTime(5000)
    expect(started).toEqual([{ width: 800, height: 600, scale: 1 }])
    vi.useRealTimers()
  })
})
