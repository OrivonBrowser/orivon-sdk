import { describe, expect, it } from 'vitest'
import { watchSize } from '../../src/page/size.js'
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
