// compare.mjs on pictures broken on purpose: what a person would call the same passes, what is missing or moved does not.
import { describe, expect, it } from 'vitest'
import { compare } from '../compare.mjs'
import { decodePng, encodePng } from '../lib/png.mjs'

interface Picture { width: number, height: number, data: Uint8Array }
const W = 200
const H = 120

function box (picture: Picture, x: number, y: number, w: number, h: number, colour: number[]): void {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) picture.data.set([...colour, 255], (j * picture.width + i) * 4)
}
/** A window with a button, a line of glyph-like strokes and a faint panel. */
function window (change: { button?: boolean, word?: boolean, panel?: boolean, move?: number, edge?: number } = {}): Picture {
  const picture = { width: W, height: H, data: new Uint8Array(W * H * 4) }
  box(picture, 0, 0, W, H, [240, 240, 240])
  if (change.panel !== false) box(picture, 100, 40, 80, 60, [225, 225, 225])
  if (change.button !== false) box(picture, 10 + (change.move ?? 0), 10, 60, 24, [60, 100, 200])
  if (change.word !== false) {
    for (let letter = 0; letter < 5; letter++) {
      box(picture, 10 + letter * 9, 50, 2, 12, [20, 20, 20])
      box(picture, 12 + letter * 9, 55, 4, 2, [20, 20, 20])
      // The soft edge of a glyph, which two renderers draw a little differently.
      box(picture, 12 + letter * 9, 50, 1, 5, [change.edge ?? 130, change.edge ?? 130, change.edge ?? 130])
    }
  }
  return picture
}

describe('compare', () => {
  it('passes the same picture, and glyph edges drawn otherwise', () => {
    expect(compare(window(), window()).same).toBe(true)
    expect(compare(window(), window({ edge: 190 })).same).toBe(true)
    expect(compare(window(), window({ move: 1 })).same).toBe(true)
  })
  it('fails a missing button, word or faint panel, and a moved button', () => {
    expect(compare(window(), window({ button: false })).same).toBe(false)
    expect(compare(window(), window({ word: false })).same).toBe(false)
    expect(compare(window(), window({ panel: false })).same).toBe(false)
    expect(compare(window(), window({ move: 4 })).same).toBe(false)
    expect(compare(window({ button: false }), window()).same).toBe(false)
  })
  it('fails pictures of different sizes', () => {
    expect(compare(window(), { width: 1, height: 1, data: new Uint8Array(4) }).same).toBe(false)
  })
  it('keeps every pixel through a PNG', () => {
    const picture = window()
    expect(Buffer.from(decodePng(encodePng(picture)).data).equals(Buffer.from(picture.data))).toBe(true)
  })
})
