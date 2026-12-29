// The window moves between screens of different scale while programs draw: they go on and say no error, and back at the
// first scale a still window is the same picture. An emulated scale sends the page no media query change, so that the
// canvas follows the scale is proven by tests/page/size.test.ts.
import { check, note, run } from './lib.mjs'

const SCALES = [2, 1.25, 3, 0.8, 1]
const bad = (b, url) => b.text(url).split('\n').filter((l) => /swap 0|vk fail|lost|stopped|pageerror|not supported/.test(l))
const canvas = (page) => page.evaluate(() => [devicePixelRatio, ...[...document.querySelectorAll('canvas')].map((c) => `${c.clientWidth}x${c.clientHeight}`)].join(' '))

const pixels = (page) => page.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => `${c.width}x${c.height}`).join(' '))

async function scale (page, cdp, factor) {
  const [width, height] = await page.evaluate(() => [innerWidth, innerHeight])
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: factor, mobile: false })
}

async function moves (s, name, program, args, alive) {
  const b = await s.browser()
  const site = await s.site(program, args)
  const url = site.url
  await b.open(url)
  if (alive !== null) await b.answer('Allow')
  await b.delay(5000)
  const page = b.page(url)
  const cdp = await b.on.app.context().newCDPSession(page)
  await scale(page, cdp, 1)
  await b.delay(1500)
  const first = await page.screenshot()
  await b.shot(page, `s-${name}-first`)
  for (const factor of SCALES) {
    b.clear()
    await scale(page, cdp, factor)
    await b.delay(2500)
    const lit = alive === null || await b.said(url, alive, 15_000)
    // Before the picture: taking one puts the emulated scale back.
    const at = await page.evaluate(() => devicePixelRatio)
    note(`${name} at ${factor}: ${await canvas(page)}, canvas pixels ${await pixels(page)}`)
    await b.shot(page, `s-${name}-${factor}`)
    check(`r-scale-${name}-${factor}`, lit && bad(b, url).length === 0 && Math.abs(at - factor) < 0.01, bad(b, url).slice(0, 4).join(' | '))
  }
  if (alive === null) check(`r-scale-${name}-back-same-picture`, first.equals(await page.screenshot()), `s-${name}-first.png and s-${name}-1.png`)
}

await run(import.meta.url, {
  async glvk (s) { await moves(s, 'glvk', 'gpu', ['gl', 'vk'], /alive \d+ gl 1 vk 1/) },
  async shm (s) { await moves(s, 'shm', 'shm', [], null) }
})
