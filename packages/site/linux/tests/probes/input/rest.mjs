// rest.mjs <seatlog.wasm> <out>: a key held, CapsLock and NumLock switched while the page is not looked at, the Compose
// key, and programs that bind an old wl_seat.
import { execFileSync } from 'node:child_process'
import { session, sleep, xdo } from './drive.mjs'

const [program, out] = process.argv.slice(2)
const check = (id, ok, seen) => console.log(ok ? `ok ${id}` : `not ok ${id} ${JSON.stringify(seen).slice(0, 400)}`)
const only = (lines, re) => lines.filter((l) => re.test(l))
const step = async (t, work, ms = 600) => { t.lines(); await work(); await sleep(ms); return t.lines() }
const typed = (l) => Buffer.from(only(l, /k\.key \d+ down/).flatMap((s) => s.split(' utf8')[1].trim().split(' ').filter(Boolean)).map((h) => parseInt(h, 16))).toString('utf8')

await session({ program, out: `${out}/keys` }, async (t) => {
  await t.page.mouse.click(400, 300)
  let l = await step(t, async () => { xdo('keydown', 'a'); await sleep(2000); xdo('keyup', 'a') })
  check('keyboard.repeat.one-press', only(l, /k\.key 30 down/).length === 1 && only(l, /k\.key 30 up/).length === 1, l)
  l = await step(t, async () => { xdo('keydown', 'a'); await sleep(800); await t.press(t.origin, 'T', ['control']); await sleep(800); xdo('keyup', 'a') }, 900)
  check('keyboard.repeat.stops-at-focus-loss', l.includes('k.leave') && only(l, /k\.key 30 down/).length === 1, l)
  // CapsLock and NumLock switched with the new tab in front, then back.
  xdo('key', 'Caps_Lock')
  await sleep(300)
  await t.press('/newtab/', 'W', ['control'])
  await sleep(900)
  await t.page.bringToFront()
  const at = await t.screenAt()
  xdo('mousemove', String(at.x + 400), String(at.y + 300), 'click', '1')
  await sleep(500)
  l = await step(t, () => xdo('key', 'a'))
  check('keyboard.capslock.set-before-focus', typed(l) === 'A', [typed(l), l])
  l = await step(t, () => xdo('key', 'Caps_Lock', 'a'))
  check('keyboard.capslock.off-again', typed(l) === 'a', [typed(l), l])
  l = await step(t, () => xdo('key', '79'))
  const first = typed(l)
  l = await step(t, () => xdo('key', 'Num_Lock', '79'))
  check('keyboard.numlock.both-states', [first, typed(l)].filter((s) => s === '7').length === 1, [first, typed(l), l])
  execFileSync('setxkbmap', ['-layout', 'us', '-option', 'compose:menu'])
  await sleep(500)
  l = await step(t, () => xdo('key', 'Multi_key', 'apostrophe', 'e'), 1200)
  check('keyboard.compose', typed(l) === 'é', [typed(l), l])
  // Whether the browser composes at all in a field of its own, which says whose the failure is.
  await t.page.evaluate(() => { const own = document.body.appendChild(document.createElement('textarea')); own.id = 'own'; own.focus() })
  await sleep(300)
  xdo('key', 'Menu', 'apostrophe', 'e')
  await sleep(800)
  console.log('note a plain field gets', JSON.stringify(await t.page.evaluate(() => { const own = document.getElementById('own'); const value = own.value; own.remove(); document.querySelector('textarea').focus(); return value })))
  await sleep(500)
  l = await step(t, () => xdo('key', 'x'))
  check('keyboard.compose.plain-after', typed(l) === 'x', [typed(l), l])
})

for (const version of [1, 4, 5, 7]) {
  await session({ program, out: `${out}/v${version}`, args: ['--ver', String(version)] }, async (t) => {
    const at = await t.screenAt()
    xdo('mousemove', String(at.x + 400), String(at.y + 300))
    await sleep(500)
    const l = await step(t, () => xdo('click', '5'))
    const has = (re) => only(l, re).length
    const good = has(/p\.axis 0 15/) === 1 && has(/value120|relative_direction/) === 0 && has(/axis_discrete 0 1$/) === (version >= 5 ? 1 : 0) &&
      has(/axis_source/) === (version >= 5 ? 1 : 0) && has(/p\.frame/) === (version >= 5 ? 1 : 0) && !t.said.output.includes('ended')
    check(`pointer.seat-version-${version}`, good, l)
  })
}
