// mpv through OpenGL ES with its own scalers draws a picture. Their lookup textures have texels past the last tap, which
// must be zero: an infinity there turns the whole picture black (libs/patches/mpv). Needs the program built:
//   ORIVON_MPV_GPU=<folder with mpv.wasm and mpv.files, or what tests/run/collect.sh made> npx vitest run tests/run/test/mpv-scalers.test.ts
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

interface Runner { open: (run: Record<string, unknown>, how: { screencast: boolean }) => Promise<unknown> }
interface Png { decodePng: (png: Buffer) => { data: Uint8Array } }

const folder = process.env.ORIVON_MPV_GPU ?? ''
const program = ['mpv-gpu.wasm', 'mpv.wasm'].map((name) => join(folder, name)).find((file) => folder !== '' && existsSync(file))
const files = ['files', 'mpv-gpu.files', 'mpv.files'].map((name) => join(folder, name)).find((each) => existsSync(each)) ?? ''

// Named at run time: the runner is plain JavaScript with no types.
const { open } = await import(new URL('../open.mjs', import.meta.url).href) as Runner
const { decodePng } = await import(new URL('../lib/png.mjs', import.meta.url).href) as Png

/** Pixels that are clearly not black: a black picture still has a few dithered ones. */
function lit (file: string): number {
  const { data } = decodePng(readFileSync(file))
  let count = 0
  for (let i = 0; i < data.length; i += 4) if (Math.max(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0) > 64) count++
  return count
}

describe.skipIf(program === undefined)('mpv --vo=gpu', () => {
  // The default filters have six taps, so two weights of each row are padding; spline36 has as many.
  it.each([[[]], [['--scale=spline36', '--cscale=spline36', '--dscale=spline36']]])('draws the video with %j', async (scalers: string[]) => {
    const clip = existsSync(join(files, 'clip720.mp4')) ? 'clip720.mp4' : 'clip.mp4'
    const out = mkdtempSync(join(tmpdir(), 'mpv-scalers-'))
    try {
      await open({
        program, files, out, width: 800, height: 600, env: {}, limit: 120,
        args: ['--no-config', '--vo=gpu', '--ao=null', '--keep-open=yes', ...scalers, `/orivon/app/${clip}`],
        steps: [{ type: 'sleep', ms: 9000 }, { type: 'sleep', ms: 6000 }, { type: 'shot', name: 'picture' }],
      }, { screencast: false })
      // The video is 800x450 of colour bars in an 800x600 window.
      expect(lit(join(out, 'picture.png'))).toBeGreaterThan(800 * 450 / 2)
    } finally {
      rmSync(out, { recursive: true, force: true })
    }
  }, 150000)
})
