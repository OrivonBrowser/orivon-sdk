// hands.mjs <fingers.wasm> <out>: a finger on a Flickable, two on a PinchArea and a PinchHandler, and a dead key through each
// of Qt's input contexts, given to `fingers` in a tab of Orivon. ORIVON names the browser. Runs through ../../run-one.sh.
import { session, sleep, xdo } from '../../input/drive.mjs'

const [program, out] = process.argv.slice(2)
const check = (id, ok, seen) => console.log(ok ? `ok ${id}` : `not ok ${id} ${JSON.stringify(seen)}`)
const has = (l, text) => l.some((s) => s.includes(text))
const number = (l, text) => Number(l.filter((s) => s.includes(text)).at(-1)?.split(text)[1]?.split(' ')[0] ?? NaN)

await session({ program, out: `${out}/touch` }, async (t) => {
  const touch = (type, points) => t.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) })
  const path = async (ways, steps = 12, ms = 16) => {
    const at = (n) => ways.map(([x0, y0, x1, y1], id) => [id, x0 + (x1 - x0) * n / steps, y0 + (y1 - y0) * n / steps])
    await touch('touchStart', at(0))
    for (let n = 1; n <= steps; n++) { await touch('touchMove', at(n)); await sleep(ms) }
    await touch('touchEnd', [])
  }
  // The first finger only announces a touch screen where the computer has none.
  await touch('touchStart', [[0, 700, 580]]); await touch('touchEnd', []); await sleep(800); t.lines()
  await touch('touchStart', [[0, 200, 90]]); await touch('touchEnd', []); await sleep(600)
  let l = t.lines(); check('touch.tap', has(l, 'tapped 1'), l)
  await path([[200, 500, 200, 250]], 10, 12); await sleep(3500)
  l = t.lines(); const dropped = number(l, 'let go '), rests = number(l, 'ended ')
  check('touch.flick', has(l, 'flick flicks') && rests > dropped + 100, l)
  await t.shot('flicked')
  await path([[580, 150, 480, 150], [620, 150, 720, 150]]); await sleep(600)
  l = t.lines(); check('touch.pinch-area', number(l, 'area pinch ') > 2, l)
  await path([[580, 450, 540, 450], [620, 450, 660, 450]]); await sleep(600)
  l = t.lines(); check('touch.pinch-handler', number(l, 'handler pinch ') > 1.3, l)
  await path([[540, 450, 600, 390], [660, 450, 600, 510]]); await sleep(600)
  l = t.lines(); check('touch.turn', Math.abs(number(l, ' turn ')) > 30, l)
  await t.shot('pinched')
})
for (const [name, env] of [['own', {}], ['compose', { QT_IM_MODULE: 'compose' }]]) {
  await session({ program, args: ['--edit'], env, out: `${out}/${name}`, layout: 'us:intl' }, async (t) => {
    let l = t.lines(); check(`context.${name}.linked`, has(l, 'plugin QComposePlatformInputContextPlugin'), l)
    await t.page.mouse.click(200, 30); await sleep(400)
    xdo('key', 'dead_acute'); await sleep(200); xdo('key', 'e'); await sleep(700)
    l = t.lines(); check(`context.${name}.dead-key`, has(l, 'text [é]'), l)
    await t.shot('typed')
  })
}
