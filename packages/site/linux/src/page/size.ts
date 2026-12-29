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
