// hands.mjs <hands.wasm> <out>: fingers, an input method, dead keys and a drag between two windows, given to a GTK program
// in a tab of Orivon (hands.c, built with GTK 3 or 4). ORIVON names the browser. Runs through ../run-one.sh.
import { session, sleep, xdo } from '../input/drive.mjs'

const [program, out] = process.argv.slice(2)
const check = (id, ok, seen) => console.log(ok ? `ok ${id}` : `not ok ${id} ${JSON.stringify(seen)}`)
const step = async (t, work, ms = 700) => { t.lines(); await work(); await sleep(ms); return t.lines() }
const touch = (t, type, points) => t.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) })
const path = async (t, ways, steps = 12, ms = 16) => {
  const at = (n) => ways.map(([x0, y0, x1, y1], id) => [id, x0 + (x1 - x0) * n / steps, y0 + (y1 - y0) * n / steps])
  await touch(t, 'touchStart', at(0))
  for (let n = 1; n <= steps; n++) { await touch(t, 'touchMove', at(n)); await sleep(ms) }
  await touch(t, 'touchEnd', [])
}
const has = (l, text) => l.some((s) => s.startsWith(text))

await session({ program, out: `${out}/one`, layout: 'us:intl' }, async (t) => {
  // A computer with no touch screen says so: its first finger is a click and announces the others.
  await touch(t, 'touchStart', [[0, 395, 570]]); await touch(t, 'touchEnd', []); await sleep(800)
  let l = await step(t, async () => { await touch(t, 'touchStart', [[0, 200, 250]]); await touch(t, 'touchEnd', []) })
  check('gesture.tap', has(l, 'tap 1'), l)
  l = await step(t, async () => { await touch(t, 'touchStart', [[0, 200, 250]]); await sleep(1200); await touch(t, 'touchEnd', []) })
  check('gesture.long-press', has(l, 'held '), l)
  l = await step(t, () => path(t, [[100, 250, 330, 255]], 8))
  check('gesture.swipe', has(l, 'swipe right'), l)
  l = await step(t, () => path(t, [[190, 250, 90, 250], [210, 250, 310, 250]]))
  check('gesture.zoom', has(l, 'zoom in'), l)
  l = await step(t, () => path(t, [[100, 200, 160, 130], [300, 300, 240, 380]]))
  check('gesture.rotate', has(l, 'rotate clockwise'), l)
  t.lines()
  await path(t, [[590, 500, 590, 250]], 10, 12)
  l = t.lines(); const before = Number(l.filter((s) => s.startsWith('scroll')).at(-1)?.slice(7) ?? 0)
  await sleep(1500); l = t.lines(); const after = Number(l.filter((s) => s.startsWith('scroll')).at(-1)?.slice(7) ?? before)
  check('kinetic.goes-on-after-the-finger', before > 0 && after > before + 30, [before, after])
  await t.shot('scrolled')
  await t.page.mouse.click(100, 60); await sleep(500)
  l = await step(t, () => t.cdp.send('Input.imeSetComposition', { text: 'にほ', selectionStart: 2, selectionEnd: 2 }))
  check('ime.preedit', has(l, 'preedit [にほ]'), l)
  await t.shot('preedit')
  l = await step(t, () => t.cdp.send('Input.insertText', { text: '日本' }))
  check('ime.commit', has(l, 'text [日本]'), l)
  l = await step(t, async () => { xdo('key', 'dead_acute'); await sleep(200); xdo('key', 'e') })
  check('deadkeys.compose', has(l, 'text [日本é]'), l)
  l = await step(t, async () => { xdo('key', 'dead_diaeresis'); await sleep(200); xdo('key', 'space') })
  check('deadkeys.alone', l.some((s) => /text \[日本é["¨]\]/.test(s)), l)
})
await session({ program, args: ['--two'], out: `${out}/two` }, async (t) => {
  await sleep(1500); await t.shot('two')
  // The second window floats over the first; where it is does not matter to a drop in its middle.
  const at = JSON.parse(process.env.SECOND ?? '[180, 200]')
  const l = await step(t, async () => {
    await t.page.mouse.move(80, 535); await t.page.mouse.down()
    for (let n = 1; n <= 20; n++) { await t.page.mouse.move(80 + (at[0] - 80) * n / 20, 535 + (at[1] - 535) * n / 20); await sleep(30) }
    await sleep(300); await t.shot('over'); await t.page.mouse.up()
  }, 1200)
  check('dnd.between-windows', has(l, 'drag begins') && has(l, 'dropped carried'), l)
  await t.shot('dropped')
})
