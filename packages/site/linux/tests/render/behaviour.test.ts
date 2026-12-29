import { afterAll, beforeAll, expect, test } from 'vitest'
import { open, type Harness } from './serve.ts'

let harness: Harness

beforeAll(async () => { harness = await open(new URL('./pixels.worker.ts', import.meta.url).pathname) }, 60_000)
afterAll(async () => { await harness.close() })

async function ask (run: string): Promise<Record<string, unknown>> {
  const answer = await harness.page.evaluate(`window.ask(${JSON.stringify({ run })})`) as { result?: Record<string, unknown>, error?: string }
  if (answer.error !== undefined || !answer.result) throw new Error(answer.error ?? 'no answer')
  console.log(run, JSON.stringify(answer.result))
  return answer.result
}

test('bitmaps are laid over what is under them, and closed', async () => {
  const found = await ask('bitmaps')
  expect(found).toMatchObject({ clear: [200, 200, 200], replaced: [0, 0, 255], closed: true, dropped: true, uploads: 2 })
  const [r, g, b] = found['blended'] as [number, number, number]
  expect(Math.abs(r - 228) <= 2 && Math.abs(g - 100) <= 2 && Math.abs(b - 100) <= 2).toBe(true)
})

test('a lost context comes back from the memory of the programs', async () => {
  expect(await ask('lostContext')).toEqual({ supported: true, released: true, differing: 0 })
})

test('buffers in pieces and grown memories are read', async () => {
  expect(await ask('splitAndGrown')).toEqual({ split: 0, grown: 0, warnings: [] })
})

test('nothing is drawn while nothing changes, and nothing hidden is drawn', async () => {
  const found = await ask('economy')
  expect(found['idle']).toEqual({ frames: 0, quads: 0, pixels: 0, bytes: 0, ticks: 0 })
  expect(found['commitOnly']).toEqual({ frames: 0, quads: 0, pixels: 0, bytes: 0, ticks: 1 })
  expect(found['small']).toEqual({ frames: 1, quads: 1, pixels: 8000, bytes: 32000, ticks: 1 })
  // New pixels of a window that another one covers cost their upload and no drawing.
  expect(found['hidden']).toMatchObject({ frames: 0, quads: 0, ticks: 1 })
  expect(found['oneWindow']).toMatchObject({ quads: 1, pixels: 1920 * 1080 })
}, 60_000)

test('a point is found on the surface, or on the part of a frame', async () => {
  const found = await ask('pointing')
  expect(found['client']).toEqual({ window: 1, surface: 1, x: 5, y: 10, part: 'client' })
  expect(found['popup']).toEqual({ window: 3, surface: 3, x: 15, y: 15, part: 'client' })
  expect(found['aroundThePopup']).toMatchObject({ window: 1, part: 'client' })
  expect(found['child']).toEqual({ window: 1, surface: 2, x: 10, y: 10, part: 'client' })
  expect(found['title']).toMatchObject({ window: 1, part: 'title', y: -20 })
  expect(found['close']).toMatchObject({ part: 'close' })
  expect(found['maximize']).toMatchObject({ part: 'title', button: 'maximize' })
  expect(found['topEdge']).toMatchObject({ part: 'edge', edges: 1 })
  expect(found['corner']).toMatchObject({ part: 'edge', edges: 10 })
  expect(found['left']).toMatchObject({ part: 'edge', edges: 4 })
  expect(found['nothing']).toBeNull()
  expect(found['maximized']).toMatchObject({ part: 'client' })
  expect(found['drawn']).toEqual({ bar: true, side: true, beyond: true, above: true })
})

test('a wrong buffer is refused aloud and given back', async () => {
  const found = await ask('refused')
  expect(found['released']).toBe(6)
  expect(found['warnings']).toHaveLength(5)
})

test('commits faster than the screen cost one upload a frame, and no program waits for its buffer', async () => {
  expect(await ask('faster')).toEqual({
    atOnce: [0], skipped: [0, 1], fast: [0, 1, 2], paced: [0, 1, 2, 0, 1], dropped: [0, 1, 2, 0, 1, 2],
    // The first commit's 10x10, then the two that waited as one upload of their two pieces.
    bytes: 3 * 10 * 10 * 4
  })
})
