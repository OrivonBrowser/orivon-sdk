// cursor.mjs <seatlog.wasm> <out>: a program's own cursor at several sizes, hotspots and scales, hidden, destroyed, and
// named shapes: what the canvas's CSS cursor is afterwards, and the picture's size.
import { session, sleep, xdo } from './drive.mjs'

const [program, out] = process.argv.slice(2)
const check = (id, ok, seen) => console.log(ok ? `ok ${id}` : `not ok ${id} ${JSON.stringify(seen).slice(0, 300)}`)
const cursor = (t) => t.page.evaluate(async () => {
  const css = document.querySelector('canvas').style.cursor
  const found = /url\("?(data:[^")]+)"?\)\s*(\d+)?\s*(\d+)?/.exec(css)
  if (found === null) return { css }
  const image = new Image()
  image.src = found[1]
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.width; canvas.height = image.height
  const g = canvas.getContext('2d')
  g.drawImage(image, 0, 0)
  const at = (x, y) => Array.from(g.getImageData(x, y, 1, 1).data).join()
  return { css: 'url', width: image.width, height: image.height, x: Number(found[2]), y: Number(found[3]), first: at(0, 0), last: at(image.width - 1, image.height - 1) }
})

const green = '0,255,0,255', red = '255,0,0,255'
const cases = [
  ['1x1', ['--cursor', '1x1:0,0'], (c) => c.css === 'url' && c.width === 1 && c.height === 1],
  ['32', ['--cursor', '32x32:5,6'], (c) => c.width === 32 && c.x === 5 && c.y === 6 && c.first === green && c.last === red],
  ['128', ['--cursor', '128x128:64,64'], (c) => c.width === 128 && c.x === 64 && c.first === green && c.last === red],
  ['256', ['--cursor', '256x256:10,10'], (c) => c.css === 'none'],
  ['scale2', ['--cursor', '32x32:4,4:2'], (c) => c.width === 32 && c.x === 4 && c.first === green && c.last === red],
  ['hotspot-outside', ['--cursor', '16x16:40,-3'], (c) => c.css === 'url' && c.x === 15 && c.y === 0],
  ['hidden', ['--cursor-hide'], (c) => c.css === 'none'],
  ['shape-text', ['--shape', '9'], (c) => c.css === 'text'],
  ['shape-zoom-out', ['--shape', '34'], (c) => c.css === 'zoom-out'],
  ['animated', ['--cursor', '32x32:0,0', '--cursor-anim'], (c) => c.css === 'url'],
  ['animated-drawn', ['--cursor', '200x200:0,0', '--cursor-anim'], (c) => c.css === 'none']
]
for (const [name, args, holds] of cases) {
  await session({ program, out: `${out}/${name}`, args }, async (t) => {
    const at = await t.screenAt()
    xdo('mousemove', String(at.x + 400), String(at.y + 300))
    // The program answers the pointer's arrival: on a busy computer that takes seconds, so it is waited for.
    const from = Date.now()
    let seen = await cursor(t)
    while (!holds(seen) && Date.now() - from < 15000) { await sleep(100); seen = await cursor(t) }
    console.log(`obs cursor.${name} after ${Date.now() - from} ms`)
    check(`cursor.${name}`, holds(seen), seen)
    if (name.startsWith('animated')) {
      await sleep(2500)
      const frames = t.lines().filter((l) => l.startsWith('cursor.frames'))
      check(`cursor.${name}.frames`, frames.includes('cursor.frames 60'), frames)
    }
    if (name === '256') { await t.shot('drawn') }
    if (name === '32') {
      xdo('mousemove', String(at.x - 100), String(at.y + 300))
      await sleep(300)
      xdo('mousemove', String(at.x + 200), String(at.y + 300))
      await sleep(500)
      check('cursor.after-leave-and-enter', (await cursor(t)).width === 32, await cursor(t))
      t.lines()
      await t.page.keyboard.press('F4')
      await sleep(600)
      const after = await cursor(t)
      check('cursor.surface-destroyed', after.css !== 'url', { after, l: t.lines() })
    }
  })
}
