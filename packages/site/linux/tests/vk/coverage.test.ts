/// <reference types="@webgpu/types" />
// Alpha to coverage where WebGPU asks for what Vulkan does not.
import { expect, it, vi } from 'vitest'
import { fitted } from '../../src/display/vk/attachments.ts'
import { coverageOf, STAND_IN } from '../../src/display/vk/coverage.ts'

it('stands an attachment in where the pipeline has none, and leaves coverage out where it cannot be had', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  expect(coverageOf(true, 4, undefined, true)).toEqual({ covers: true, standIn: true })
  expect(coverageOf(true, 4, STAND_IN, true)).toEqual({ covers: true, standIn: false })
  expect(coverageOf(true, 1, STAND_IN, true)).toEqual({ covers: false, standIn: false })
  expect(coverageOf(true, 4, { ...STAND_IN, gpu: 'r32float' }, true)).toEqual({ covers: false, standIn: false })
  expect(warn.mock.calls.length).toBe(2)
  warn.mockRestore()
})

it('gives a pipeline that does not write the stand-in a target for it', () => {
  const target = { colors: [STAND_IN], depth: undefined, samples: 4, spare: true }
  expect(fitted({ colors: [], depth: undefined, samples: 4 }, target)).toEqual(['rgba8unorm'])
})
