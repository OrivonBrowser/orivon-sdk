// layout(early_fragment_tests): Vulkan tests depth and stencil before such a shader runs. WebGPU's tests come after a
// shader that stores or discards, so the draw is made to look as if they had come first:
// - a shader that stores looks at a copy of the depth and stencil as they were before the draw, and gives up what fails;
// - one that discards is followed by the same draw with the tests alone, for what was discarded to be written too.

import type { Format } from './formats.ts'
import type { EntryPoint } from './naga.ts'
import type { View } from './objects.ts'
import { WORK } from './limits.ts'
import type { Frame } from './transfer.ts'

/** LOOK, SHORT and COMPARE_AT of gpu/vk/naga/src/early.rs. */
const LOOK = 4, SHORT = 8, COMPARE_AT = 4
/** Where the shader reads the copies, in group 0. */
const DEPTH_BINDING = 998, STENCIL_BINDING = 997
export const isBefore = (group: number, binding: number): boolean => group === 0 && (binding === DEPTH_BINDING || binding === STENCIL_BINDING)

/** What is fixed of a pipeline's tests. */
export interface Tests { format: Format | undefined, depth: boolean, writes: boolean, compare: number, /** The comparisons of the two faces, where stencil is tested. */ stencil: [number, number] | undefined, samples: number, biased: boolean }

export interface Early {
  /** Whether the shader is to look at the copy, and the flags that make it so. */
  looks: boolean
  flags: number
  /** The comparison of the stencil test, 0 where the shader does not look at it. */
  stencil: number
  /** Whether the tests are drawn again alone. */
  again: boolean
}

/** Every comparison but "never" and "always" can be looked ahead at. */
const looked = (compare: number): boolean => compare > 0 && compare < 7

export function earlyOf (fragment: EntryPoint | undefined, discards: boolean | undefined, t: Tests): { early?: Early, said?: string } {
  const stenciled = t.stencil !== undefined && t.format?.stencil === true, deep = t.depth && t.format?.depth === true
  if (fragment === undefined || discards === undefined || !(deep || stenciled)) return {}
  const [front = 0, back = 0] = t.stencil ?? []
  const depth = deep && looked(t.compare), stencil = stenciled && (looked(front) || looked(back))
  const stores = fragment.written.length > 0 && (depth || stencil)
  const cannot = stores && (t.samples > 1 || (depth && t.biased) || (stencil && front !== back))
  const looks = stores && !cannot
  return {
    early: { looks, flags: LOOK | (t.format?.gpu === 'depth16unorm' ? SHORT : 0) | (depth ? t.compare << COMPARE_AT : 0), stencil: stencil ? front : 0, again: discards && (t.writes || stenciled) },
    ...(cannot ? { said: 'early_fragment_tests with several samples, a depth bias or faces of different stencil tests: a shader stores also for what fails the tests' } : {}),
  }
}

/** A pass whose every draw is followed by one of the tests alone. */
export function tested (pass: GPURenderPassEncoder, own: GPURenderPipeline, tests: GPURenderPipeline): GPURenderPassEncoder {
  const both = (draw: () => void): void => {
    draw()
    pass.setPipeline(tests)
    draw()
    pass.setPipeline(own)
  }
  return {
    setIndexBuffer: (...a: Parameters<GPURenderPassEncoder['setIndexBuffer']>) => { pass.setIndexBuffer(...a) },
    draw: (...a: Parameters<GPURenderPassEncoder['draw']>) => { both(() => { pass.draw(...a) }) },
    drawIndexed: (...a: Parameters<GPURenderPassEncoder['drawIndexed']>) => { both(() => { pass.drawIndexed(...a) }) },
    drawIndirect: (...a: Parameters<GPURenderPassEncoder['drawIndirect']>) => { both(() => { pass.drawIndirect(...a) }) },
    drawIndexedIndirect: (...a: Parameters<GPURenderPassEncoder['drawIndexedIndirect']>) => { both(() => { pass.drawIndexedIndirect(...a) }) },
  } as unknown as GPURenderPassEncoder
}

/** The copy of a pass's depth and stencil, made again once a draw may have changed them. */
export class Before {
  private depth: View | undefined
  private texture: GPUTexture | undefined
  private spent = 0
  private said = false
  stale = true

  begin (depth: View | undefined): void {
    this.depth = depth
    this.texture = undefined
    this.stale = true
  }

  /** Copies the depth, between two passes. Past a quarter of what a submit may ask for, the draws of a pass look at the copy there is. */
  take (frame: Frame, encoder: GPUCommandEncoder): void {
    const view = this.depth
    if (view === undefined) return
    const { gpu, width, height } = view.image
    const mipLevel = view.desc.baseMipLevel ?? 0
    const size = { width: Math.max(1, width >> mipLevel), height: Math.max(1, height >> mipLevel) }
    const units = size.width * size.height / 512
    if (this.texture !== undefined && this.spent + units > WORK / 4) {
      if (!this.said) frame.log('early_fragment_tests in very many draws of one submit: the later ones look at an older depth, and a shader may store for what fails the tests')
      this.said = true
      this.stale = false
      return
    }
    frame.spend(units)
    this.spent += units
    if (this.texture === undefined) {
      this.texture = frame.device.createTexture({ size, format: gpu.format, usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING })
      frame.scratch.push(this.texture)
    }
    encoder.copyTextureToTexture({ texture: gpu, mipLevel, origin: { x: 0, y: 0, z: view.desc.baseArrayLayer ?? 0 } }, { texture: this.texture }, size)
    this.stale = false
  }

  view (binding: number): GPUTextureView | undefined {
    return this.texture?.createView({ aspect: binding === DEPTH_BINDING ? 'depth-only' : 'stencil-only' })
  }
}
