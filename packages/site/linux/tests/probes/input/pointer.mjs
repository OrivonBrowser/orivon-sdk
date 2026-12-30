// pointer.mjs <seatlog.wasm> <out>: the pointer as a hand moves it, by the X server's own events: buttons together,
// released outside the window and after the tab lost the keyboard, the wheel, a touchpad's small steps, enter and leave.
import { session, sleep, xdo } from './drive.mjs'

const [program, out] = process.argv.slice(2)
let failed = 0
const check = (id, ok, seen) => { console.log(ok ? `ok ${id}` : `not ok ${id} ${JSON.stringify(seen)}`); if (!ok) failed++ }
const only = (lines, re) => lines.filter((l) => re.test(l))

await session({ program, out, args: [] }, async (t) => {
  const at = await t.screenAt()
  const move = (x, y) => xdo('mousemove', String(at.x + x), String(at.y + y))
  const step = async (run) => { t.lines(); await run(); await sleep(350); return t.lines() }
  await step(() => { move(400, 300); xdo('click', '1') })
  let l = await step(() => move(420, 310))
  check('pointer.motion', l.join('|') === 'p.motion 420 310|p.frame', l)
  l = await step(() => xdo('mousedown', '1'))
  check('pointer.button.left', l.join('|') === 'p.button 272 down 420 310|p.frame', l)
  l = await step(() => xdo('mousedown', '3'))
  check('pointer.button.second-held', only(l, /button/).join() === 'p.button 273 down 420 310', l)
  l = await step(() => xdo('mousedown', '2'))
  check('pointer.button.third-held', only(l, /button/).join() === 'p.button 274 down 420 310', l)
  l = await step(() => xdo('mouseup', '1'))
  check('pointer.button.first-released-first', only(l, /button/).join() === 'p.button 272 up 420 310', l)
  // Chromium tells a page nothing of a second button let go outside the window: it is told when the pointer is back.
  l = await step(() => { move(-200, 700); xdo('mouseup', '3'); xdo('mouseup', '2'); move(200, 100) })
  check('pointer.button.released-outside', only(l, /button/).map((s) => s.split(' ').slice(1, 3).join(' ')).sort().join() === '273 up,274 up', l)
  l = await step(() => { xdo('mousedown', '1'); move(-200, 700); xdo('mouseup', '1') })
  check('pointer.button.one-released-outside', only(l, /button 272 up/).length === 1 && l.includes('p.leave'), l)
  l = await step(() => move(200, 100))
  check('pointer.enter', l[0] === 'p.enter 200 100' && l.includes('p.frame'), l)
  l = await step(() => move(900, 100))
  check('pointer.leave', l[0] === 'p.leave' && l[1] === 'p.frame', l)
  move(400, 300)
  await sleep(300)
  for (const [b, code] of [['8', 275], ['9', 276]]) {
    l = await step(() => { xdo('mousedown', b); xdo('mouseup', b) })
    check(`pointer.button.${code}`, only(l, /button/).map((s) => s.split(' ').slice(1, 3).join(' ')).join() === `${code} down,${code} up`, l)
  }
  check('pointer.button.back-keeps-the-tab', !t.page.isClosed() && t.said.exit === null, t.said.exit)

  for (const [id, b, axis, sign] of [['down', '5', 0, ''], ['up', '4', 0, '-'], ['left', '6', 1, '-'], ['right', '7', 1, '']]) {
    l = await step(() => xdo('click', b))
    check(`wheel.${id}`, l.includes('p.axis_source 0') && l.includes(`p.axis_value120 ${axis} ${sign}120`) && l.includes(`p.axis ${axis} ${sign}15.00`) &&
      l.includes(`p.axis_relative_direction ${axis} 0`) && l.filter((s) => s === 'p.frame').length === 1, l)
  }
  l = await step(() => xdo('click', '--repeat', '5', '--delay', '5', '5'))
  check('wheel.five-fast', only(l, /value120/).reduce((sum, s) => sum + Number(s.split(' ')[2]), 0) === 600, l)
  l = await step(() => xdo('keydown', 'Shift_L', 'click', '5', 'keyup', 'Shift_L'))
  check('wheel.shift', only(l, /p\.axis /).length === 1 && only(l, /k\.key 42 down/).length === 1, l)
  l = await step(() => xdo('keydown', 'Control_L', 'click', '5', 'keyup', 'Control_L'))
  check('wheel.control', only(l, /p\.axis /).length === 1, l)
  console.log('note control+wheel', JSON.stringify(only(l, /axis|zoom|configured/)))
  // A touchpad's event: pixel deltas that are no notch of a wheel. The X server here has no touchpad to make one.
  l = await step(() => t.page.evaluate(() => { document.querySelector('canvas').dispatchEvent(new WheelEvent('wheel', { deltaX: 3, deltaY: 4, clientX: 400, clientY: 300, cancelable: true })) }))
  check('touchpad.source', l.includes('p.axis_source 2') && l.includes('p.axis 0 4.00') && l.includes('p.axis 1 3.00') && only(l, /value120|discrete/).length === 0, l)

  // A key and a button held while the person opens a tab, comes back.
  move(400, 300)
  await sleep(300)
  l = await step(async () => { xdo('keydown', 'Shift_L'); xdo('mousedown', '1'); await sleep(200); await t.press(t.origin, 'T', ['control']); await sleep(600); xdo('keyup', 'Shift_L'); xdo('mouseup', '1') })
  check('focus.newtab.button-up', only(l, /button 272 up/).length === 1 || only(l, /p\.leave/).length === 1, l)
  check('focus.newtab.left', l.includes('k.leave'), l)
  l = await step(async () => { await t.press('/newtab/', 'W', ['control']); await sleep(800); await t.page.bringToFront(); move(410, 300) })
  check('focus.back.enter', only(l, /k\.enter/).join() === 'k.enter' && only(l, /k\.modifiers/).at(-1) === 'k.modifiers 0 0 0 0', l)
  l = await step(() => xdo('key', 'a'))
  check('focus.back.no-modifier-stuck', only(l, /utf8/)[0] === 'k.key 30 down sym a utf8 61', l)
  // Alt+Tab with no window manager: the browser's window loses the focus.
  l = await step(async () => { xdo('keydown', 'Alt_L'); await sleep(100); await t.on.app.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows()[0].blur()); await sleep(300); xdo('keyup', 'Alt_L') })
  console.log('note window.blur', JSON.stringify(l))
  await t.shot('end')
})
console.log(`${failed} not ok`)
