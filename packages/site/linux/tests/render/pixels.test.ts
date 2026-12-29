// The renderer's pixels in headless Chromium.
import { afterAll, beforeAll, expect, test } from 'vitest'
import { open, type Harness } from './serve.ts'
import type { Result } from './cases.ts'

let harness: Harness

beforeAll(async () => { harness = await open(new URL('./pixels.worker.ts', import.meta.url).pathname) }, 60_000)
afterAll(async () => { await harness.close() })

async function ask<T> (run: string, options: object = {}): Promise<T> {
  const answer = await harness.page.evaluate(`window.ask(${JSON.stringify({ run, options })})`) as { result?: T, error?: string }
  if (answer.error !== undefined) throw new Error(answer.error)
  return answer.result as T
}

test('fixed scenes show what the reference says', async () => {
  const results = await ask<Result[]>('cases')
  expect(results.length).toBeGreaterThan(20)
  expect(results.filter((r) => r.count !== 0 || r.warnings.length > 0)).toEqual([])
}, 120_000)

test.each([
  { scale: 1, frames: false }, { scale: 2, frames: false }, { scale: 1.25, frames: false },
  { scale: 1, frames: true }, { scale: 1.5, frames: true }
])('random changes drawn piece by piece equal a full redraw (scale $scale, frames $frames)', async ({ scale, frames }) => {
  const result = await ask<{ runs: number, failed: unknown[], quads: { piece: number, full: number } }>('random', { seeds: 8, steps: 60, scale, frames })
  console.log(`scale ${scale}, frames ${String(frames)}: ${result.runs} states, ${result.quads.piece} quads drawn piece by piece, ${result.quads.full} from nothing`)
  expect(result.failed).toEqual([])
}, 300_000)
