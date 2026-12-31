/// <reference types="@webgpu/types" />
// A layout WebGPU refuses is said with the binding and the browser's reason, not only as invalid.
import { beforeAll, expect, it, vi } from 'vitest'
import { Layouts, type Stage } from '../../src/display/vk/layouts.ts'
import type { LayoutBinding } from '../../src/display/vk/objects.ts'

beforeAll(() => { vi.stubGlobal('GPUShaderStage', { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 }) })

it('names the set, the binding, its kind and why', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  let asked = 0
  const device = {
    pushErrorScope: () => {},
    popErrorScope: async () => asked++ === 0 ? { message: 'read-write access of rgba8unorm is not supported' } : null,
    createBindGroupLayout: () => ({}),
    createPipelineLayout: () => ({}),
  } as unknown as GPUDevice
  const stage = {
    translated: { bindings: [{ group: 0, binding: 6, type: 'storage-texture', access: 'read-write', format: 'rgba8unorm', dim: '2d' }] },
    entry: { used: [0] },
    visibility: 4,
  } as unknown as Stage
  const sets = [[{ binding: 3, type: 3, count: 1, stages: 32 }]] as LayoutBinding[][]
  new Layouts(device).build([stage], sets, new Set())
  await Promise.resolve()
  await Promise.resolve()
  expect(warn.mock.calls.flat().join()).toBe('orivon vulkan: not supported: the layout of descriptor set 0 (binding 3: read-write storage image of rgba8unorm in compute): read-write access of rgba8unorm is not supported')
  warn.mockRestore()
})
