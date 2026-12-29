// vkcube and es2gears in split view and a GTK 4 window (widget factory) behind them in a hidden tab, for MINUTES
// (default 30): the memory of each of the browser's processes every minute, and each still draws at the end. The programs
// are in PROGRAMS as vkcube.wasm, es2gears.wasm and wf.wasm, its data folder GTK_FILES.
import { check, note, press, run } from './lib.mjs'

const MINUTES = Number(process.env.MINUTES ?? 30)

await run(import.meta.url, {
  async soak (s) {
    const b = await s.browser()
    const behind = await s.site('wf', [], { name: 'behind', files: process.env.GTK_FILES, env: { GSK_RENDERER: 'ngl' } })
    const cube = await s.site('vkcube', ['--suppress_popups'], { name: 'cube' })
    const gl = await s.site('es2gears', [], { name: 'front' })
    b.allowAll()
    await b.open(behind.url)
    await b.delay(20_000)
    await b.shot(b.page(behind.url), 'soak-gtk-first')
    await b.open(cube.url, true)
    await b.delay(5000)
    await b.open(gl.url, true)
    await b.delay(3000)
    await press(b.on.app, gl.url, 'Tab', ['control', 'shift'])
    await b.delay(1000)
    await b.on.chrome.evaluate(() => { window.orivonShell.runCommand('split.toggle') })
    const rows = []
    const stopped = []
    for (let minute = 0; minute <= MINUTES; minute++) {
      if (minute > 0) await b.delay(60_000)
      const by = {}
      for (const m of await b.metrics()) by[m.type] = (by[m.type] ?? 0) + Math.round(m.kb / 1024)
      rows.push(by)
      note(`minute ${minute}: ${Object.entries(by).map(([k, v]) => `${k} ${v} MB`).join(', ')}`)
      for (const [name, url] of [['cube', cube.url], ['gears', gl.url]]) {
        const page = b.page(url)
        const one = await page.screenshot()
        await b.delay(700)
        const moves = !one.equals(await page.screenshot())
        if (!moves) stopped.push(`${name} at minute ${minute}`)
        if (minute % 10 === 0) await b.shot(page, `soak-${name}-${minute}`)
      }
      note(`gears: ${b.text(gl.url).split('\n').filter((l) => /FPS/i.test(l)).at(-1)}`)
    }
    check('s-soak-draws', stopped.length === 0, stopped.join(' | '))
    check('s-soak-no-loss', !/lost|swap 0|vk fail|pageerror|out of memory/i.test(b.text()), b.text().split('\n').filter((l) => /lost|swap 0|fail|pageerror|memory/i.test(l)).slice(0, 5).join(' | '))
    // The GTK window, hidden all that time, is drawn when its tab is shown.
    await press(b.on.app, gl.url, '1', ['control'])
    await b.delay(5000)
    const page = b.page(behind.url)
    await b.shot(page, 'soak-gtk-last')
    const before = await page.screenshot()
    await page.mouse.click(400, 80)
    await b.delay(1500)
    check('r-hidden-long', !before.equals(await page.screenshot()), 'soak-gtk-first.png and soak-gtk-last.png; a click changes the window')
    // Growth is the last third against the second.
    const mean = (from, to, k) => rows.slice(from, to).reduce((a, r) => a + (r[k] ?? 0), 0) / Math.max(1, to - from)
    const third = Math.floor(rows.length / 3)
    const grew = Object.keys(rows.at(-1)).map((k) => [k, Math.round(mean(2 * third, rows.length, k) - mean(third, 2 * third, k))])
    check('s-soak-memory', grew.every(([, v]) => v < 60), grew.map(([k, v]) => `${k} ${v} MB`).join(', '))
  }
})
