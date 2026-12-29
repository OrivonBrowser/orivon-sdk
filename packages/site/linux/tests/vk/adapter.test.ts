/// <reference types="@webgpu/types" />
// The decoder starts before it is known whether it may use the graphics card.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ASK_MS, allowedGpu } from '../../src/display/vk/adapter.ts'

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
