/// <reference types="@webgpu/types" />
// The decoder starts before it is known whether it may use the graphics card.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ASK_MS, allowedGpu, requestDevice } from '../../src/display/vk/adapter.ts'

const gpu = {} as GPU

describe('the browser\'s WebGPU', () => {
  afterEach(() => { vi.useRealTimers() })

  it('is none where there is none', async () => {
    expect(await allowedGpu(undefined)).toBeUndefined()
  })

  it('is taken when it is given later', async () => {
    let give: (g: GPU) => void = () => {}
    const asked = allowedGpu(new Promise<GPU>(resolve => { give = resolve }))
    give(gpu)
    expect(await asked).toBe(gpu)
  })

  it('is none when no answer comes', async () => {
    vi.useFakeTimers()
    const asked = allowedGpu(new Promise<GPU>(() => {}))
    await vi.advanceTimersByTimeAsync(ASK_MS)
    expect(await asked).toBeUndefined()
  })
})

describe('the device asked of the card', () => {
  // A program blends into 32-bit float colour (Sascha Willems' hdr), which WebGPU allows only with this feature.
  it('asks for float32-blendable where the card has it, and for nothing the card lacks', async () => {
    let asked: GPUDeviceDescriptor | undefined
    const adapter = { limits: {}, features: new Set(['float32-blendable']), requestDevice: async (d: GPUDeviceDescriptor) => { asked = d; return {} as GPUDevice } }
    await requestDevice(adapter as unknown as GPUAdapter)
    expect([...asked?.requiredFeatures ?? []]).toEqual(['float32-blendable'])
  })
})
