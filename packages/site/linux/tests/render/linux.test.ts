// Linux is the judge of transforms, scale and viewport. WESTON_SHOTS names a folder with 1/screen.png and 2/screen.png, made by
// `linux/run.sh <folder>/<scale> <scale>`; without it there is nothing to compare with.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { open, type Harness } from './serve.ts'

const shots = process.env['WESTON_SHOTS']

describe.skipIf(!shots)('the same scene as Weston draws it', () => {
  let harness: Harness
  beforeAll(async () => { harness = await open(new URL('./pixels.worker.ts', import.meta.url).pathname) }, 60_000)
  afterAll(async () => { await harness.close() })

  test.each([1, 2])('at an output scale of %i', async (scale) => {
    const png = (await readFile(join(shots as string, String(scale), 'screen.png'))).toString('base64')
    const answer = await harness.page.evaluate(`window.ask(${JSON.stringify({ run: 'linux', options: { png, scale } })})`) as { result?: unknown, error?: string }
    console.log(`scale ${scale}`, answer.error ?? JSON.stringify(answer.result))
    expect(answer.result).toMatchObject({ count: 0, compared: `${320 * scale}x${240 * scale}` })
  })
})
