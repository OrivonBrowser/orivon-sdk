// held.mjs <seatlog.wasm> <out> (run by ../../run-one.sh): a key held while the address bar is clicked. The browser's page is told
// nothing (no blur, no focus loss, no key up), so the program keeps the key down and, repeating keys itself, types it for ever.
// Seen on an X display without a window manager.
import { session, sleep, xdo } from '../drive.mjs'

const [program, out] = process.argv.slice(2)
await session({ program, out }, async (t) => {
  const at = await t.screenAt()
  xdo('mousemove', String(at.x + 400), String(at.y + 300)); xdo('click', '1'); await sleep(700)
  await t.page.evaluate(() => { window.__events = []; for (const n of ['blur', 'focus', 'keydown', 'keyup']) window.addEventListener(n, (e) => window.__events.push(`${n}.${e.code ?? ''}`), true) })
  xdo('keydown', 'a'); await sleep(500); t.lines()
  const bar = await t.on.chrome.evaluate(() => { const r = document.querySelector('#address').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
  xdo('mousemove', String(at.x + Math.round(bar[0])), String(at.y - 76 + Math.round(bar[1]))); xdo('click', '1'); await sleep(700)
  xdo('keyup', 'a'); await sleep(700)
  console.log('the page heard', JSON.stringify(await t.page.evaluate(() => window.__events)), "focus", await t.page.evaluate(() => `${document.hasFocus()} ${document.visibilityState} ${document.activeElement?.tagName}`))
  console.log('the program heard', JSON.stringify(t.lines().filter((l) => l.startsWith('k.'))))
})
