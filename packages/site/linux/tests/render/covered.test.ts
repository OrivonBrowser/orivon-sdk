import { describe, expect, it } from 'vitest'
import { covered } from '../../src/display/render/covered.ts'
import type { SurfaceState, WindowState } from '../../src/seams.ts'

const XRGB = 1, ARGB = 0
const screen = { width: 800, height: 600, scale: 1 }

function state (id: number, width: number, height: number, format: number): SurfaceState {
  return {
    id, content: { kind: 'pixels', views: () => [], offset: 0, stride: width * 4, width, height, format }, damage: [],
    scale: 1, transform: 0, size: { width, height }, input: undefined, opaque: [], below: [], above: []
  }
}
function window (id: number, x: number, y: number, width: number, height: number): WindowState {
  return { id, surface: id, role: 'toplevel', x, y, geometry: { x: 0, y: 0, width, height }, title: '', appId: '', decorated: false, active: false, maximized: false, fullscreen: false }
}
const unseen = (windows: WindowState[], states: SurfaceState[]): number[] =>
  [...covered(windows, (id) => states.find((each) => each.id === id), screen)].sort((a, b) => a - b)

describe('covered', () => {
  it('is what lies wholly under opaque windows, alone or together', () => {
    const under = window(1, 0, 0, 800, 600)
    const states = [state(1, 800, 600, XRGB), state(2, 800, 600, XRGB), state(3, 400, 600, XRGB)]
    expect(unseen([under, window(2, 0, 0, 800, 600)], states)).toEqual([1])
    expect(unseen([under, window(3, 0, 0, 400, 600)], states)).toEqual([])
    expect(unseen([under, window(3, 0, 0, 400, 600), window(4, 400, 0, 400, 600)], [...states, state(4, 400, 600, XRGB)])).toEqual([1])
  })

  it('is not what lies under a window that is seen through', () => {
    expect(unseen([window(1, 0, 0, 800, 600), window(2, 0, 0, 800, 600)], [state(1, 800, 600, XRGB), state(2, 800, 600, ARGB)])).toEqual([])
  })

  it('is what lies outside the canvas', () => {
    expect(unseen([window(1, 900, 0, 100, 100)], [state(1, 100, 100, XRGB)])).toEqual([1])
  })
})
