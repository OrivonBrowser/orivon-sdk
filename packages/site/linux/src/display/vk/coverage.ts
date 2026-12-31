// Alpha to coverage. WebGPU takes the alpha from the colour attachment at location 0, which must have one, and
// wants four samples. Vulkan asks for neither: where there is no attachment there, the pass gets one that stands
// in and is thrown away; where coverage cannot be had at all, the draws are made without it, and that is said.

import type { Target } from './clear.ts'
import { FORMATS, type Format } from './formats.ts'
import type { Pass } from './pass.ts'
import type { Frame } from './transfer.ts'

/** VK_FORMAT_R8G8B8A8_UNORM */
export const STAND_IN = FORMATS.get(37) as Format
const said = new Set<string>()

function not (what: string): void {
  if (!said.has(what)) console.warn(`orivon vulkan: not supported: alpha to coverage ${what}: every covered sample is drawn`)
  said.add(what)
}

export function coverageOf (asked: boolean, samples: number, first: Format | undefined, fragment: boolean): { covers: boolean, standIn: boolean } {
  const no = { covers: false, standIn: false }
  if (!asked || !fragment) return no
  if (samples < 2) not('with one sample a pixel')
  else if (first !== undefined && !/^(rgba|bgra|rgb10a2)[0-9a-z]*(unorm|float|unorm-srgb)$/.test(first.gpu)) not('with a first colour attachment that has no alpha')
  else return { covers: true, standIn: first === undefined }
  return no
}

/** Adds the stand-in to the pass, and answers with what its pipelines must then be made for. `drawn`: the samples
 *  of its draws, which a pass with no attachment has no other way to say. */
export function standingIn (frame: Frame, pass: Pass, drawn: number): Target {
  if (pass.target.colors[0] !== undefined) return pass.target
  const view = pass.surfaces.depth ?? pass.surfaces.colors.find(v => v !== undefined)
  const samples = view === undefined ? drawn : pass.target.samples
  const size = view === undefined
    ? [pass.area.x + pass.area.width, pass.area.y + pass.area.height]
    : [Math.max(1, view.image.width >> (view.desc.baseMipLevel ?? 0)), Math.max(1, view.image.height >> (view.desc.baseMipLevel ?? 0))]
  const [width = 1, height = 1] = size
  frame.spend(width * height * samples / 512)
  const texture = frame.device.createTexture({ size: [Math.max(1, width), Math.max(1, height)], format: STAND_IN.gpu, sampleCount: samples, usage: GPUTextureUsage.RENDER_ATTACHMENT })
  frame.scratch.push(texture)
  const [, ...rest] = pass.descriptor.colorAttachments
  pass.descriptor.colorAttachments = [{ view: texture.createView(), loadOp: 'clear', storeOp: 'store' }, ...rest]
  const [, ...colors] = pass.target.colors
  return { ...pass.target, samples, colors: [STAND_IN, ...colors], spare: true }
}
