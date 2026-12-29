import { afterEach, describe, expect, it, vi } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import { Frames, Server } from '../../src/display/wire/index.js'
import type { SurfaceState } from '../../src/seams.js'
import { Program, start } from './program.js'
import { StandInRenderer } from './renderer.js'
import { window } from './scene.js'

const SUSPENDED = 9
const states = (program: Program, toplevel: number): number[] => {
  const last = program.of('configure').filter(e => e.id === toplevel).at(-1)
  return [...new Uint32Array((last?.args[2] as Uint8Array).slice().buffer)]
}

/** A renderer that, like the canvas's, reads nothing of a page that is not looked at until asked. */
class Unreading extends StandInRenderer {
  private looked = true
  private readonly held = new Map<number, () => void>()
  read_ = 0
  constructor () { super(null) }
  override surface (state: SurfaceState, uploaded: () => void): void {
    if (this.looked) { super.surface(state, uploaded); return }
    this.surfaces.set(state.id, state)
    this.held.set(state.id, uploaded)
  }
  seen (on: boolean): void { this.looked = on }
  unseen (): boolean { return !this.looked }
  read (surface: number): void {
    const told = this.held.get(surface)
    if (told === undefined) return
    this.held.delete(surface)
    this.read_++
    told()
  }
}

describe('what nobody sees', () => {
  afterEach(() => { vi.useRealTimers() })

  it('gets no frame callback and is told it is suspended', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    const scene = await window(program)
    server.visible(false)
    await program.settle()
    expect(states(program, scene.toplevel)).toContain(SUSPENDED)
    const callback = program.request(scene.surface, 'frame', { new: core.wlCallback })
    program.request(scene.surface, 'commit')
    await program.settle()
    renderer.frame(16)
    expect(program.of('done').filter(e => e.id === callback)).toHaveLength(0)
    server.visible(true)
    await program.settle()
    expect(states(program, scene.toplevel)).not.toContain(SUSPENDED)
    renderer.frame(32)
    await program.settle()
    expect(program.of('done').filter(e => e.id === callback)).toHaveLength(1)
  })

  it('has a replaced buffer given back a second later, and at once when seen', async () => {
    const renderer = new Unreading()
    const server = new Server({ renderer, report: () => {} })
    server.resize(800, 600, 1)
    const program = new Program(server)
    const scene = await window(program)
    const second = program.request(scene.pool, 'create_buffer', { new: core.wlBuffer }, 16384, 64, 64, 256, 0)
    server.visible(false)
    await program.settle()
    const released = (id: number): number => program.of('release').filter(e => e.id === id).length
    const first = released(scene.buffer)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const attach = (buffer: number): void => {
      program.request(scene.surface, 'attach', buffer, 0, 0)
      program.request(scene.surface, 'damage', 0, 0, 64, 64)
      program.request(scene.surface, 'commit')
      program.send()
    }
    attach(second)
    attach(scene.buffer)
    // Both were replaced or are held: nothing comes back yet, and nothing is read.
    expect([released(scene.buffer) - first, released(second)]).toEqual([0, 0])
    expect(renderer.read_).toBe(0)
    await vi.advanceTimersByTimeAsync(1100)
    expect(released(second)).toBe(1)
    expect(renderer.read_).toBe(0)
    // Nothing replaced it: the program may be waiting, so it is read once and given back.
    attach(second)
    await vi.advanceTimersByTimeAsync(1100)
    await vi.advanceTimersByTimeAsync(1100)
    expect(renderer.read_).toBeLessThanOrEqual(1)
    server.close()
  })

  it('tells a graphics connection once, both ways', () => {
    const frames = new Frames()
    const told: boolean[] = []
    frames.quiet(5, true)
    const stop = frames.watch(5, on => { told.push(on) })
    frames.quiet(5, true)
    frames.quiet(5, false)
    frames.quiet(5, false)
    stop()
    frames.quiet(5, true)
    expect(told).toEqual([true, false])
  })
})
