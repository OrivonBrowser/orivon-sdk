// The step `drawn`: what is written at a place known before is waited for, and a run says late from never.
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { encodePng } from '../run/lib/png.mjs'
import { checkSteps } from '../run/lib/steps.mjs'
import { takeSteps } from '../run/lib/tab-steps.mjs'
import { SITES } from './sites.mjs'

const WIDTH = 120
let out: string
beforeEach(() => { out = mkdtempSync(join(tmpdir(), 'orivon-drawn-')) })
afterEach(() => { rmSync(out, { recursive: true, force: true }) })

/** A terminal with its cursor on `cell` of `line`, `scale` pixels to one of the tab's. */
function terminal (line: number, cell: number, scale: number): Buffer {
  const width = WIDTH * scale
  const height = 60 * scale
  const data = new Uint8Array(width * height * 4).fill(255)
  for (let y = (2 + 13 * line) * scale; y < (15 + 13 * line) * scale; y++) {
    for (let x = (2 + 6 * cell) * scale; x < (8 + 6 * cell) * scale; x++) data.set([0, 0, 0, 255], (y * width + x) * 4)
  }
  return encodePng({ width, height, data })
}

/** A tab that shows `pictures` one after another, the last for good. */
function tab (pictures: Buffer[]) {
  let at = 0
  return {
    screenshot: async () => pictures[Math.min(at++, pictures.length - 1)],
    evaluate: async () => WIDTH,
    waitForTimeout: async () => {}
  }
}

const steps = (SITES.find((site) => site.name === 'xterm')?.steps ?? []).filter((step) => step.type === 'drawn')
const [prompt, answer] = steps

test('a terminal waits for the prompt and for the answer', () => {
  expect(steps.map((step) => (step as { name?: string }).name)).toEqual(['prompt', 'answer'])
  checkSteps(steps)
})

test.each([1, 2])('the shell that writes late is waited for, at scale %i', async (scale) => {
  const result: { took?: Record<string, number> } = {}
  await takeSteps({ page: tab([terminal(0, 0, scale), terminal(0, 0, scale), terminal(0, 2, scale)]), run: { out }, steps: [prompt], result })
  await takeSteps({ page: tab([terminal(0, 15, scale), terminal(1, 0, scale), terminal(2, 0, scale), terminal(2, 2, scale)]), run: { out }, steps: [answer], result })
  expect(Object.keys(result.took ?? {})).toEqual(['prompt', 'answer'])
})

test('a shell that never writes fails the run, and what was there instead is kept', async () => {
  const result: { took?: Record<string, number> } = {}
  await expect(takeSteps({ page: tab([terminal(0, 0, 1)]), run: { out }, steps: [{ ...prompt, limit: 20 }], result })).rejects.toThrow('"prompt" was not drawn within 20 ms')
  expect(result.took).toBeUndefined()
  expect(existsSync(join(out, 'prompt-never.png'))).toBe(true)
})
