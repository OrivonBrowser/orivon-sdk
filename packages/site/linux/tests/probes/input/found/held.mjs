// held.mjs <seatlog.wasm> <out> (run by ../../run-one.sh): a key held while the address bar is clicked. The browser tells the
// page it lost the focus, and the program is told its keyboard left, with no key up of its own, as under Linux: it stops
// repeating. Playwright makes every page believe it has the focus for ever, so that is switched off first.
import { session, sleep, xdo } from '../drive.mjs'

const [program, out] = process.argv.slice(2)
await session({ program, out }, async (t) => {
  const at = await t.screenAt()
  xdo('mousemove', String(at.x + 400), String(at.y + 300)); xdo('click', '1'); await sleep(700)
  await t.page.evaluate(() => { window.__events = []; for (const n of ['blur', 'focus', 'keydown', 'keyup']) window.addEventListener(n, (e) => window.__events.push(`${n}.${e.code ?? ''}`), true) })
  await t.on.app.evaluate(async ({ webContents }, part) => {
    const { debugger: wire } = webContents.getAllWebContents().find((one) => one.getURL().startsWith(part))
    wire.attach('1.3')
    await wire.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: false })
    wire.detach()
  }, t.origin)
  xdo('keydown', 'a'); await sleep(500); console.log('held', JSON.stringify(t.lines()))
  const bar = await t.on.chrome.evaluate(() => { const r = document.querySelector('#address').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
  xdo('mousemove', String(at.x + Math.round(bar[0])), String(at.y - 76 + Math.round(bar[1]))); xdo('click', '1'); await sleep(700)
  xdo('keyup', 'a'); await sleep(700)
  const heard = await t.page.evaluate(() => window.__events)
  console.log('the page heard', JSON.stringify(heard), 'focus', await t.page.evaluate(() => `${document.hasFocus()} ${document.visibilityState} ${document.activeElement?.tagName}`))
  const told = t.lines().filter((l) => l.startsWith('k'))
  console.log('the program heard', JSON.stringify(told))
  console.log(`${heard.includes('blur.') && told.some((l) => /leave/.test(l)) ? 'ok' : 'not ok'} focus.held-over-the-address-bar`)
})
