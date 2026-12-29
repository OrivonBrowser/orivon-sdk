// The scene of linux/scene.c, for the renderer, compared with the screenshot Weston took of it.
import { difference, pixels, screen, show, type Difference } from './screen.ts'
import { World, XRGB, pattern } from './world.ts'

export async function againstLinux ({ png, scale }: { png: string, scale: number }): Promise<Difference & { compared: string, rounded: number }> {
  const world = new World()
  const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0))
  const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), { colorSpaceConversion: 'none' })
  const paper = new OffscreenCanvas(image.width, image.height).getContext('2d') as OffscreenCanvasRenderingContext2D
  paper.drawImage(image, 0, 0)
  const want = new Uint8Array(paper.getImageData(0, 0, image.width, image.height).data.buffer)

  const children = []
  for (let t = 0; t < 8; t++) {
    world.picture(t + 2, 36 * scale, 22 * scale, pattern(3), XRGB, { transform: t, scale, size: (t & 1) === 1 ? { width: 22, height: 36 } : { width: 36, height: 22 } })
    children.push({ surface: t + 2, x: 10 + (t % 4) * 60, y: 10 + Math.floor(t / 4) * 60 })
  }
  world.picture(10, 48, 32, pattern(5), XRGB, { transform: 1, scale: 2, size: { width: 16, height: 24 } })
  world.picture(11, 48 * scale, 32 * scale, pattern(7), XRGB, { scale, source: { x: 5, y: 4, width: 30, height: 20 }, size: { width: 30, height: 20 } })
  children.push({ surface: 10, x: 10, y: 130 }, { surface: 11, x: 80, y: 130 })
  world.picture(1, 320 * scale, 240 * scale, pattern(1), XRGB, { scale, size: { width: 320, height: 240 }, above: children })
  world.window(1, 1, 0, 0, { maximized: true })

  const target = screen(320, 240, scale)
  show(target, world)
  const got = pixels(target)
  // On an output of scale 1 the picture of buffer scale 2 is shrunk, so each pixel is the mean of four: the two round a half
  // apart. That rectangle may differ by one, and nothing else by anything.
  let rounded = 0
  if (scale === 1) {
    for (let y = 130; y < 154; y++) {
      for (let at = (y * 320 + 10) * 4; at < (y * 320 + 26) * 4; at++) {
        if (got[at] === want[at] || Math.abs((got[at] as number) - (want[at] as number)) > 1) continue
        want[at] = got[at] as number
        rounded++
      }
    }
  }
  const found = difference(got, want, target.canvas.width, 0)
  target.renderer.close()
  return { ...found, rounded, compared: `${image.width}x${image.height}` }
}
