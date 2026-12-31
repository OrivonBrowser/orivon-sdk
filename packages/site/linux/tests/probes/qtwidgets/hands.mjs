// hands.mjs <probe-live.wasm> <out>: dead keys and a finger given to a Qt program in a tab of Orivon (src/live.cpp). Runs through ../run-one.sh.
import { session, sleep, xdo } from '../input/drive.mjs'

const [program, out] = process.argv.slice(2)
const check = (id, ok, seen) => console.log(ok ? `ok ${id}` : `not ok ${id} ${JSON.stringify(seen)}`)
const has = (l, text) => l.some((s) => s.startsWith(text))
const touch = (t, type, points) => t.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) })

await session({ program, out, layout: 'us:intl' }, async (t) => {
  await sleep(1500); await t.shot('first'); console.log(t.lines().join(' | '))
  await t.page.mouse.click(100, 48); await sleep(500); t.lines()
  xdo('key', 'dead_acute'); await sleep(300); xdo('key', 'e'); await sleep(800)
  let l = t.lines(); check('deadkeys.compose', has(l, 'live text é'), l)
  await touch(t, 'touchStart', [[0, 700, 450]]); await touch(t, 'touchEnd', []); await sleep(800); t.lines()
  await touch(t, 'touchStart', [[0, 400, 150]]); await sleep(100); await touch(t, 'touchEnd', []); await sleep(800)
  l = t.lines(); check('touch.begin', has(l, 'live touch'), l)
  await touch(t, 'touchStart', [[0, 200, 320]]); await sleep(80); await touch(t, 'touchEnd', []); await sleep(1200)
  l = t.lines(); check('touch.presses-a-button', has(l, 'live dialog open'), l); await t.shot('end')
})
