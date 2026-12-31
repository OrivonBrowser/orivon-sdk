// away.mjs <away.wasm> <out>: what was copied outside is offered to a program only once it is pasted in the page (H045),
// and a program of a page the person has left cannot take the clipboard, with the serial of an old press or without (H044).
import { session, sleep } from '../input/drive.mjs'

const [program, out] = process.argv.slice(2)
const check = (id, ok, seen) => console.log(ok ? `ok ${id}` : `not ok ${id} ${JSON.stringify(seen)}`)

await session({ program, out, ready: 'away: ready' }, async (t) => {
  const outside = (text) => t.on.app.evaluate(({ clipboard }, given) => { if (given !== undefined) clipboard.writeText(given); return clipboard.readText() }, text)
  await outside('a secret of elsewhere')
  await t.page.mouse.click(400, 300)
  await t.page.keyboard.press('a')
  await sleep(800)
  let l = t.lines()
  check('H045.not-offered-before-a-paste', l.includes('away: key 30') && !l.some((s) => s.startsWith('away: selection ') && !s.endsWith('none')), l)
  await t.press(t.origin, 'T', ['control'])
  await sleep(11000)
  l = t.lines()
  check('H044.keyboard-gone', l.includes('away: no keyboard'), l)
  check('H044.clipboard-untouched', l.includes('away: claims') && await outside() === 'a secret of elsewhere', [l, await outside()])
  await t.press('/newtab/', 'W', ['control'])
  await sleep(1000)
  await t.page.mouse.click(400, 300)
  await t.page.keyboard.press('b')
  await sleep(500)
  check('H044.clipboard-untouched-after-coming-back', await outside() === 'a secret of elsewhere', await outside())
  await t.page.keyboard.press('Control+v')
  await sleep(1500)
  l = t.lines()
  check('H045.offered-once-pasted', l.includes('away: pasted a secret of elsewhere'), l)
  await t.shot('after')
})
