/// <reference types="@webgpu/types" />
import { describe, expect, it } from 'vitest'
import { gpuQuestion } from '../../src/page/gpu-ask.ts'

const gpu = (answer: () => Promise<unknown>): { asked: number, get: () => GPU } => {
  const counted = { asked: 0, get: () => ({ requestAdapter: () => { counted.asked++; return answer() } }) as unknown as GPU }
  return counted
}

describe('the question for the graphics card', () => {
  it('is asked once, and every program gets the same answer', async () => {
    const card = gpu(async () => ({}))
    const ask = gpuQuestion(card.get)
    expect(await Promise.all([ask(), ask()])).toEqual([true, true])
    expect(await ask()).toBe(true)
    expect(card.asked).toBe(1)
  })

  it('is asked again where a no was given while there was no card, and not where a person gave it', async () => {
    let there = false
    const card = gpu(async () => there ? {} : null)
    const ask = gpuQuestion(card.get)
    expect(await ask(false)).toBe(false)
    expect(await ask(false)).toBe(false)
    there = true
    expect(await ask(true)).toBe(true)
    expect(card.asked).toBe(2)
    const refused = gpu(async () => null)
    const again = gpuQuestion(refused.get)
    expect([await again(true), await again(true), await again(false)]).toEqual([false, false, false])
    expect(refused.asked).toBe(1)
  })

  it('is no where the person refuses, where asking fails and where there is no WebGPU', async () => {
    expect(await gpuQuestion(gpu(async () => null).get)()).toBe(false)
    expect(await gpuQuestion(gpu(async () => { throw new Error('refused') }).get)()).toBe(false)
    expect(await gpuQuestion(() => undefined)()).toBe(false)
  })
})
