// Fixed scenes, each compared with the reference.
import { reference } from './reference.ts'
import { BACKGROUND, difference, pixels, screen, show, type Difference } from './screen.ts'
import { ABGR, ARGB, RGB565, World, XBGR, XRGB, pattern } from './world.ts'

export interface Result extends Difference { name: string, tolerance: number, warnings: string[] }

interface Case { name: string, scale?: number, tolerance?: number, build: (world: World) => void }

const one = (name: string, build: Case['build'], more: Partial<Case> = {}): Case => ({ name, build, ...more })

const transforms = [0, 1, 2, 3, 4, 5, 6, 7].map((transform) => one(`transform ${transform}`, (world) => {
  const odd = (transform & 1) === 1
  world.picture(1, 36, 22, pattern(3), XRGB, { transform, size: odd ? { width: 22, height: 36 } : { width: 36, height: 22 } })
  world.window(1, 1, 7, 5)
}))

export const cases: Case[] = [
  one('every format, side by side', (world) => {
    [ARGB, XRGB, ABGR, XBGR, RGB565].forEach((format, i) => {
      world.picture(i + 1, 16, 16, pattern(i, format === ARGB || format === ABGR), format)
      world.window(i + 1, i + 1, i * 18 + 2, 4)
    })
  }, { tolerance: 1 }),
  one('see-through surfaces over one another', (world) => {
    world.picture(1, 50, 40, pattern(1, true))
    world.picture(2, 50, 40, pattern(2, true))
    world.window(1, 1, 5, 5); world.window(2, 2, 30, 20)
  }, { tolerance: 1 }),
  one('an opaque region over a see-through surface', (world) => {
    world.picture(1, 60, 40, pattern(1), XRGB)
    world.picture(2, 40, 30, pattern(2, true), ARGB, { opaque: [{ x: 8, y: 6, width: 20, height: 16 }] })
    world.window(1, 1, 0, 0); world.window(2, 2, 20, 8)
  }, { tolerance: 1 }),
  one('rows with padding', (world) => { world.picture(1, 31, 17, pattern(5), XRGB, {}, 12); world.window(1, 1, 3, 3) }),
  one('a window partly off the canvas', (world) => { world.picture(1, 40, 40, pattern(6), XRGB); world.window(1, 1, -13, 70) }),
  one('a window inside its shadows', (world) => {
    world.picture(1, 50, 40, pattern(8, true))
    world.window(1, 1, 20, 20, { geometry: { x: 10, y: 8, width: 30, height: 24 } })
  }, { tolerance: 1 }),
  one('subsurfaces below and above', (world) => {
    world.picture(2, 20, 20, pattern(2), XRGB)
    world.picture(3, 20, 20, pattern(3, true))
    world.picture(4, 8, 8, pattern(4), XRGB)
    world.picture(1, 40, 30, pattern(1, true), ARGB, { below: [{ surface: 2, x: -6, y: -4 }], above: [{ surface: 3, x: 30, y: 20 }] })
    world.surfaces.get(3)?.above.push({ surface: 4, x: 14, y: 2 })
    world.window(1, 1, 20, 15)
  }, { tolerance: 1 }),
  ...transforms,
  one('a buffer of scale 2 on a canvas of scale 2', (world) => {
    world.picture(1, 60, 40, pattern(9), XRGB, { scale: 2, size: { width: 30, height: 20 } }); world.window(1, 1, 5, 3)
  }, { scale: 2 }),
  one('a buffer of scale 1 on a canvas of scale 2 stays sharp', (world) => { world.picture(1, 30, 20, pattern(10), XRGB); world.window(1, 1, 5, 3) }, { scale: 2 }),
  one('a buffer made for a scale of 1.25', (world) => {
    world.picture(1, 79, 53, pattern(11), XRGB, { size: { width: 63, height: 42 } }); world.window(1, 1, 4, 3)
  }, { scale: 1.25 }),
  one('a buffer of scale 1 on a canvas of scale 1.5', (world) => { world.picture(1, 41, 29, pattern(12), XRGB); world.window(1, 1, 3, 3) }, { scale: 1.5, tolerance: 2 }),
  one('a source rectangle, shown larger', (world) => {
    world.picture(1, 64, 64, pattern(13), XRGB, { source: { x: 10, y: 12, width: 20, height: 16 }, size: { width: 60, height: 48 } }); world.window(1, 1, 6, 6)
  }),
  one('a source rectangle at fractions', (world) => {
    world.picture(1, 64, 64, pattern(14), XRGB, { source: { x: 10.5, y: 12.25, width: 21.5, height: 17 }, size: { width: 50, height: 40 } }); world.window(1, 1, 2, 2)
  }, { tolerance: 2 }),
  one('a source rectangle of a turned buffer', (world) => {
    world.picture(1, 48, 32, pattern(15), XRGB, { transform: 1, scale: 2, source: { x: 2, y: 3, width: 8, height: 12 }, size: { width: 32, height: 48 } }); world.window(1, 1, 4, 4)
  })
]

export function runCases (): Result[] {
  return cases.map(({ name, scale = 1, tolerance = 0, build }) => {
    const world = new World()
    build(world)
    const target = screen(100, 90, scale)
    show(target, world)
    const { width, height } = target.canvas
    const found = difference(pixels(target), reference(world, width, height, scale, BACKGROUND), width, tolerance)
    target.renderer.close()
    return { name, tolerance, warnings: target.warnings, ...found }
  })
}

