// A long random run of changes. After each, what the renderer drew piece by piece must equal a drawing from nothing.
import type { Rect, SurfaceState, WindowState } from '../../src/seams.ts'
import { reference } from './reference.ts'
import { BACKGROUND, difference, pixels, screen, show, type Difference, type Screen } from './screen.ts'
import { ARGB, World, XRGB, pattern, random } from './world.ts'

const WIDTH = 160
const HEIGHT = 130
const ROOTS = [1, 2, 3, 4]
const CHILDREN = [5, 6]

export interface Run { seed: number, step: number, against: 'full redraw' | 'reference', difference: Difference, log: string[] }

interface Sim { world: World, live: Screen, roll: (below: number) => number, log: string[] }

function fresh (sim: Sim, id: number): void {
  const { world, roll } = sim
  const old = world.surfaces.get(id)
  const argb = roll(2) === 0
  const child = CHILDREN.includes(id)
  const width = (child ? 6 : 24) + roll(child ? 24 : 60)
  const height = (child ? 6 : 16) + roll(child ? 20 : 48)
  world.picture(id, width, height, pattern(roll(1000), argb), argb ? ARGB : XRGB, old ? { below: old.below, above: old.above } : {})
}

function commit (sim: Sim, id: number, state: SurfaceState): void {
  sim.world.surfaces.set(id, state)
  sim.live.renderer.surface(state, () => {})
}

function change (sim: Sim): void {
  const { world, roll, live, log } = sim
  const pick = <T>(list: readonly T[]): T => list[roll(list.length)] as T
  const ids = [...world.surfaces.keys()]
  const id = pick(ids.length > 0 ? ids : ROOTS)
  const state = world.surfaces.get(id)
  const window = world.windows.length > 0 ? pick(world.windows) : undefined
  const op = roll(14)
  log.push(`op ${op} surface ${id} window ${window?.id ?? '-'}`)
  if (op <= 2 && state?.content?.kind === 'pixels') {
    // New pixels in part of the surface.
    const { width, height, format } = state.content
    const x = roll(width), y = roll(height)
    const area = { x, y, width: 1 + roll(width - x), height: 1 + roll(height - y) }
    world.paint(id, area, pattern(roll(1000), format === ARGB))
    commit(sim, id, { ...state, damage: [area] })
  } else if (op === 3) {
    fresh(sim, id)
    commit(sim, id, world.surfaces.get(id) as SurfaceState)
  } else if (op === 4 && window) {
    window.x = roll(WIDTH) - 30
    window.y = roll(HEIGHT) - 10
  } else if (op === 5 && window) {
    world.windows = world.windows.filter((w) => w !== window)
    world.windows.splice(roll(world.windows.length + 1), 0, window)
  } else if (op === 6 && state) {
    const rect = (): Rect => ({ x: roll(20), y: roll(20), width: roll(50), height: roll(40) })
    commit(sim, id, { ...state, damage: [], opaque: roll(3) === 0 ? [] : [rect(), rect()] })
    // A program that declares a region opaque draws no see-through pixel there.
    if (state.content?.kind === 'pixels' && state.content.format === ARGB) commit(sim, id, { ...state, damage: [], opaque: [] })
  } else if (op === 7) {
    const parent = world.surfaces.get(pick(ROOTS))
    const child = pick(CHILDREN)
    if (!parent) return
    // A surface has one parent.
    for (const other of ROOTS) {
      const state = world.surfaces.get(other)
      if (state && other !== parent.id) commit(sim, other, { ...state, damage: [], above: state.above.filter((p) => p.surface !== child), below: state.below.filter((p) => p.surface !== child) })
    }
    const list = roll(2) === 0 ? 'above' : 'below'
    const without = (of: SurfaceState['above']): SurfaceState['above'] => of.filter((p) => p.surface !== child)
    const next = { ...parent, damage: [], above: without(parent.above), below: without(parent.below) }
    if (roll(3) > 0) next[list].push({ surface: child, x: roll(60) - 15, y: roll(50) - 15 })
    commit(sim, parent.id, next)
  } else if (op === 8) {
    if (window && roll(2) === 0) world.windows = world.windows.filter((w) => w !== window)
    else {
      const root = pick(ROOTS)
      if (world.surfaces.has(root) && !world.windows.some((w) => w.surface === root)) world.window(root, root, roll(100), 30 + roll(60), { decorated: roll(2) === 0 })
    }
  } else if (op === 9 && window) {
    const patch: Partial<WindowState> = pick([{ active: !window.active }, { title: `title ${roll(100)}` }, { decorated: !window.decorated }, { maximized: !window.maximized }])
    Object.assign(window, patch)
  } else if (op === 10) {
    world.surfaces.delete(id)
    world.pictures.delete(id)
    live.renderer.drop(id)
  } else if (op === 11 && state?.content) {
    const transform = roll(8)
    const odd = (transform & 1) === 1
    const { width, height } = state.content
    commit(sim, id, { ...state, damage: [], transform, size: odd ? { width: height, height: width } : { width, height } })
  } else if (op === 12 && state?.content) {
    const { width, height } = state.content
    const { source, ...rest } = state
    const plain = { ...rest, damage: [], transform: 0, size: { width: width + roll(20), height: height + roll(20) } }
    commit(sim, id, source ? plain : { ...plain, source: { x: roll(5), y: roll(5), width: width - 5, height: height - 5 } })
  } else if (op === 13 && window && state) {
    window.geometry = roll(2) === 0 ? { x: 0, y: 0, ...state.size } : { x: roll(6), y: roll(6), width: 10 + roll(60), height: 10 + roll(40) }
  }
}

/** `frames` lets windows have title bars, which only the two renderers can be compared on. */
export function runRandom ({ seeds, steps, scale, frames }: { seeds: number, steps: number, scale: number, frames: boolean }): { runs: number, failed: Run[], quads: { piece: number, full: number } } {
  const live = screen(WIDTH, HEIGHT, scale)
  const whole = screen(WIDTH, HEIGHT, scale)
  const failed: Run[] = []
  let runs = 0
  for (let seed = 1; seed <= seeds && failed.length === 0; seed++) {
    const sim: Sim = { world: new World(), live, roll: random(seed * 2971), log: [] }
    for (const id of [...ROOTS, ...CHILDREN]) live.renderer.drop(id)
    for (const id of [...ROOTS, ...CHILDREN]) fresh(sim, id)
    for (const id of ROOTS) sim.world.window(id, id, sim.roll(100), 20 + sim.roll(70), { decorated: frames && sim.roll(2) === 0 })
    show(live, sim.world)
    for (let step = 0; step < steps && failed.length === 0; step++) {
      for (let n = sim.roll(3); n >= 0; n--) change(sim)
      if (!frames) for (const w of sim.world.windows) w.decorated = false
      live.renderer.windows(sim.world.windows)
      live.renderer.flush()
      for (const id of [...ROOTS, ...CHILDREN]) whole.renderer.drop(id)
      for (const state of sim.world.surfaces.values()) whole.renderer.surface({ ...state, damage: [] }, () => {})
      whole.renderer.windows(sim.world.windows)
      whole.renderer.resize(WIDTH, HEIGHT, scale)
      whole.renderer.flush()
      const got = pixels(live)
      const { width, height } = live.canvas
      runs++
      const report = (against: Run['against'], found: Difference): void => { if (found.count !== 0) failed.push({ seed, step, against, difference: found, log: sim.log.slice(-6) }) }
      report('full redraw', difference(got, pixels(whole), width, 0))
      // Stretched pictures are filtered by the graphics side, to within 2 of the reference.
      if (!frames) report('reference', difference(got, reference(sim.world, width, height, scale, BACKGROUND), width, 3))
    }
  }
  const quads = { piece: live.renderer.stats.quads, full: whole.renderer.stats.quads }
  live.renderer.close(); whole.renderer.close()
  return { runs, failed, quads }
}
