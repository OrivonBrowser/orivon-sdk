// rate.mjs <program.wasm> [args...] [--files <folder>]: a game that never stops, in a tab: how many pictures a second reach the
// screen and what its processes use of the processor, while the tab is seen and while it is hidden. Uses tests/run/open.mjs.
import { readFileSync, readdirSync } from 'node:fs'
import { open } from '../run/open.mjs'
import { readCli } from '../run/lib/cli.mjs'

/** Seconds of processor the browser's processes have used, from /proc. */
function used () {
  let ticks = 0
  for (const pid of readdirSync('/proc').filter((name) => /^\d+$/.test(name))) {
    try {
      if (!/chrom|headless/.test(readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0')[0])) continue
      const fields = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ')
      ticks += Number(fields[11]) + Number(fields[12])
    } catch { /* the process ended while it was read */ }
  }
  return ticks / 100
}

const SPAN = 5
const run = readCli('rate.mjs <program.wasm> [args...] [--files <folder>] [--env K=V] [--size WxH] [--out <folder>]', {})
run.steps = [{ type: 'sleep', ms: 8000 }]
const measure = async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  let drawn = 0
  cdp.on('Page.screencastFrame', ({ sessionId }) => { drawn++; cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {}) })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 10, maxWidth: 160, maxHeight: 120 })
  for (const state of ['visible', 'hidden']) {
    await page.evaluate((value) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value })
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => value === 'hidden' })
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)
    await new Promise((resolve) => setTimeout(resolve, 2000))
    const before = used(); drawn = 0
    await new Promise((resolve) => setTimeout(resolve, SPAN * 1000))
    console.log(`${state}: ${(drawn / SPAN).toFixed(1)} pictures a second, ${((used() - before) / SPAN * 100).toFixed(0)}% of one processor`)
  }
}
const result = await open(run, { keep: measure })
if (result.error !== null) console.log(result.error)
