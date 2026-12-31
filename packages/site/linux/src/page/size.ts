// The canvas's size in window units and the screen's pixels per unit, told when either changes.

import type { Size } from './protocol.js'

export function watchSize (element: HTMLElement, changed: (size: Size) => void, signal: AbortSignal): () => Size {
  const view = element.ownerDocument.defaultView ?? window
  const now = (): Size => ({ width: Math.max(1, element.clientWidth), height: Math.max(1, element.clientHeight), scale: view.devicePixelRatio || 1 })
  let last = now()
  const check = (): void => {
    const next = now()
    if (next.width === last.width && next.height === last.height && next.scale === last.scale) return
    last = next
    changed(next)
  }
  const observer = new view.ResizeObserver(check)
  observer.observe(element)
  // A window moved to another screen keeps its size and changes its density.
  const density = (): void => {
    view.matchMedia(`(resolution: ${view.devicePixelRatio}dppx)`).addEventListener('change', () => { check(); density() }, { once: true, signal })
  }
  density()
  signal.addEventListener('abort', () => { observer.disconnect() })
  return () => last
}

/**
 * Calls `start` with the size once the element has one, at once where it has it: a tab not yet given its place is 0 or 1
 * wide, and a program told of a screen that small may keep it. One still without a size after `limit` ms (hidden on
 * purpose) is started at the window's, or 800x600.
 */
export function whenSized (element: HTMLElement, size: () => Size, start: (size: Size) => void, signal: AbortSignal, limit = 5000): void {
  const view = element.ownerDocument.defaultView ?? window
  const sized = (): boolean => element.clientWidth > 1 && element.clientHeight > 1
  if (sized()) { start(size()); return }
  const done = (first: Size): void => {
    observer.disconnect()
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
    start(first)
  }
  const observer = new view.ResizeObserver(() => { if (sized()) done(size()) })
  const timer = setTimeout(() => {
    done({ width: view.innerWidth > 1 ? view.innerWidth : 800, height: view.innerHeight > 1 ? view.innerHeight : 600, scale: size().scale })
  }, limit)
  const stop = (): void => { observer.disconnect(); clearTimeout(timer) }
  signal.addEventListener('abort', stop, { once: true })
  observer.observe(element)
}
