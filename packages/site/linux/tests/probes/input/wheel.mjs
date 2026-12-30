// wheel.mjs <seatlog.wasm> <out>: what the tab says of a wheel's event, and what the program is told of it: one notch
// and three notches in one event (CDP), three clicks of the X server's wheel.
import { session, sleep, xdo } from './drive.mjs'

// cdp-3 is one event of three notches with the ticks of one, which only an automation tool makes; x-3-busy is how a wheel
// turned faster than the page reads it arrives.
const [program, out] = process.argv.slice(2)
await session({ program, out }, async (t) => {
  const at = await t.screenAt()
  xdo('mousemove', String(at.x + 400), String(at.y + 300))
  await t.page.evaluate(() => { globalThis.wheels = []; document.querySelector('canvas').addEventListener('wheel', (e) => globalThis.wheels.push([e.deltaX, e.deltaY, e.deltaMode, e.wheelDeltaX, e.wheelDeltaY]), { capture: true }) })
  for (const [name, work] of [['cdp-1', () => t.page.mouse.wheel(0, 120)], ['cdp-3', () => t.page.mouse.wheel(0, 360)], ['x-1', () => xdo('click', '5')], ['x-3', () => xdo('click', '--repeat', '3', '--delay', '0', '5')], ['x-3-busy', async () => {
    const busy = t.page.evaluate(() => { const until = Date.now() + 800; while (Date.now() < until); })
    await sleep(100)
    xdo('click', '--repeat', '3', '--delay', '20', '5')
    await busy
  }]]) {
    t.lines()
    await t.page.evaluate(() => { globalThis.wheels.length = 0 })
    await work()
    await sleep(500)
    console.log('note', name, JSON.stringify(await t.page.evaluate(() => globalThis.wheels)), t.lines().filter((l) => /axis_value120|p\.axis /.test(l)).join(', '))
  }
})
