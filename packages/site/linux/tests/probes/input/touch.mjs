// touch.mjs <seatlog.wasm> <out>: fingers on the tab (CDP touch events): ten at once, cancel, and a program with no
// wl_touch, for which a finger is the pointer: tap, drag, long press, two fingers scroll.
import { session, sleep } from './drive.mjs'

const [program, out] = process.argv.slice(2)
const check = (id, ok, seen) => console.log(ok ? `ok ${id}` : `not ok ${id} ${JSON.stringify(seen)}`)
const only = (lines, re) => lines.filter((l) => re.test(l))
const touch = (t, type, points) => t.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) })
const step = async (t, work, ms = 500) => { t.lines(); await work(); await sleep(ms); return t.lines() }

await session({ program, out: `${out}/touch` }, async (t) => {
  // A computer with no touch screen says so: its first finger is a click, and announces wl_touch for the next.
  let first = await step(t, async () => { await touch(t, 'touchStart', [[0, 60, 90]]); await touch(t, 'touchEnd', []) })
  check('touch.first-finger-clicks-and-announces', first.includes('seat.capabilities 7') && only(first, /p\.button/).length === 2, first)
  let l = await step(t, async () => { await touch(t, 'touchStart', [[0, 100, 200]]); await touch(t, 'touchMove', [[0, 130, 230]]); await touch(t, 'touchEnd', []) })
  check('touch.down-motion-up', l.join('|').replace(/t\.down (\d+)/, 't.down N') !== '' && only(l, /t\.down \d+ 100 200/).length === 1 && only(l, /t\.motion \d+ 130 230/).length === 1 && only(l, /t\.up \d+/).length === 1 && only(l, /t\.frame/).length === 3, l)
  check('touch.no-pointer-events', only(l, /^p\./).length === 0, l)
  const ten = Array.from({ length: 10 }, (_, i) => [i, 100 + i * 50, 200 + i * 10])
  l = await step(t, async () => { for (let n = 1; n <= 10; n++) await touch(t, 'touchStart', ten.slice(0, n)) }, 800)
  const ids = only(l, /t\.down/).map((s) => Number(s.split(' ')[1]))
  check('touch.ten.down', ids.length === 10 && new Set(ids).size === 10, l)
  l = await step(t, () => touch(t, 'touchMove', ten.map(([i, x, y]) => [i, x + 5, y + 5])), 800)
  check('touch.ten.motion', new Set(only(l, /t\.motion/).map((s) => s.split(' ')[1])).size === 10, l)
  l = await step(t, () => touch(t, 'touchEnd', []), 800)
  check('touch.ten.up', only(l, /t\.up/).length === 10, l)
  l = await step(t, async () => { await touch(t, 'touchStart', [[0, 100, 200], [1, 300, 200]]); await touch(t, 'touchCancel', []) })
  check('touch.cancel', only(l, /t\.cancel/).length >= 1, l)
  l = await step(t, async () => { await touch(t, 'touchStart', [[0, 100, 200]]); await touch(t, 'touchEnd', []) })
  check('touch.after-cancel', only(l, /t\.down/).length === 1 && only(l, /t\.up/).length === 1, l)
  l = await step(t, async () => { await touch(t, 'touchStart', [[0, 100, 200]]); await t.press(t.origin, 'T', ['control']); await sleep(800) })
  check('touch.newtab-while-down', only(l, /t\.(up|cancel)/).length >= 1, l)
  await t.press('/newtab/', 'W', ['control']); await sleep(800)
  await touch(t, 'touchCancel', []).catch(() => {})
  l = await step(t, async () => { await touch(t, 'touchStart', [[0, 200, 200]]); await touch(t, 'touchEnd', []) })
  check('touch.after-newtab', only(l, /t\.down \d+ 200 200/).length === 1 && only(l, /t\.up/).length === 1, l)
})

await session({ program, out: `${out}/emulated`, args: ['--no-touch'] }, async (t) => {
  const buttons = (l) => only(l, /p\.button/).map((s) => s.split(' ').slice(1, 3).join(' ')).join()
  let l = await step(t, async () => { await touch(t, 'touchStart', [[0, 200, 200]]); await touch(t, 'touchEnd', []) })
  check('emulated.tap', buttons(l) === '272 down,272 up' && l.some((s) => s.startsWith('p.enter 200 200') || s.startsWith('p.motion 200 200')), l)
  l = await step(t, async () => { await touch(t, 'touchStart', [[0, 200, 200]]); for (let i = 1; i <= 5; i++) await touch(t, 'touchMove', [[0, 200 + i * 20, 200]]); await touch(t, 'touchEnd', []) })
  check('emulated.drag', buttons(l) === '272 down,272 up' && l.includes('p.motion 300 200'), l)
  l = await step(t, async () => { await touch(t, 'touchStart', [[0, 250, 250]]); await sleep(900); await touch(t, 'touchEnd', []) })
  check('emulated.long-press', buttons(l) === '273 down,273 up', l)
  l = await step(t, async () => { await touch(t, 'touchStart', [[0, 200, 300], [1, 300, 300]]); for (let i = 1; i <= 4; i++) await touch(t, 'touchMove', [[0, 200, 300 - i * 20], [1, 300, 300 - i * 20]]); await touch(t, 'touchEnd', []) })
  const scrolled = only(l, /p\.axis 0/).reduce((sum, s) => sum + Number(s.split(' ')[2]), 0)
  check('emulated.two-finger-scroll', Math.abs(scrolled - 80) <= 2 && buttons(l) === '' && l.includes('p.axis_source 2'), [scrolled, l])
})
