// Whether a pipeline fits the pass it draws in. Vulkan asks for a compatible render pass, WebGPU for the very formats,
// and a pipeline bound to another takes the device with it. Linux's drivers draw with one whose colour formats alone
// differ (an offscreen pass's pipeline used on the window), so it is made again for those; the rest cannot be drawn.

import type { Target } from './clear.ts'
import type { Format } from './formats.ts'

export interface Outputs { colors: (Format | undefined)[], depth: GPUTextureFormat | undefined, samples: number }

/** 'same', the pass's colour formats to make the pipeline for, or 'cannot'. */
export function fitted (pipeline: Outputs, target: Target): 'same' | 'cannot' | (GPUTextureFormat | undefined)[] {
  const bare = target.depth === undefined && target.colors.every(f => f === undefined)
  if (bare) return 'same'
  if (pipeline.depth !== target.depth?.gpu || pipeline.samples !== target.samples) return 'cannot'
  let other = false
  const count = Math.max(pipeline.colors.length, target.colors.length)
  for (let i = 0; i < count; i++) {
    const made = pipeline.colors[i]
    const given = target.colors[i]
    if (made?.gpu === given?.gpu) continue
    // A stand-in attachment is one no pipeline need write.
    if (made === undefined && i === 0 && target.spare === true) { other = true; continue }
    if (made === undefined || given === undefined || made.sample !== given.sample) return 'cannot'
    other = true
  }
  return other ? Array.from({ length: count }, (_, i) => target.colors[i]?.gpu) : 'same'
}
