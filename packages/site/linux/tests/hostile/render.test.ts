// The renderer in headless Chromium against surfaces that make no sense.
import { afterAll, beforeAll, expect, test } from 'vitest'
import { open, type Harness } from '../render/serve.ts'

let harness: Harness

beforeAll(async () => { harness = await open(new URL('./render.worker.ts', import.meta.url).pathname) }, 60_000)
afterAll(async () => { await harness.close() })

test('surfaces that make no sense never stop the renderer', async () => {
  const seeds = Number(process.env.FUZZ_SEEDS ?? 12)
  const answer = await harness.page.evaluate(`window.ask({ options: { seeds: ${seeds} } })`) as { result: { threw: string[], seen: number[] } }
  expect(answer.result.threw).toEqual([])
  expect(answer.result.seen).toEqual(new Array(seeds).fill(255))
}, 600_000)
