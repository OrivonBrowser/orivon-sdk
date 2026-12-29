// start.mjs <program.wasm> [the options of tests/run/open.mjs] [-- its arguments]: the time to the first window from the
// start of the program, in a browser that has not run it (cold) and again in the same page once it was ended (warm), and the
// processor time while nothing is asked of it. The console says one line.
import { writeFileSync } from 'node:fs'
import { open } from '../run/open.mjs'
import { decodePng } from '../run/lib/png.mjs'
import { readCli } from '../run/lib/cli.mjs'

const run = readCli('start.mjs <program.wasm> [options of open.mjs]')
let warm
const result = await open({ ...run, measure: true, steps: [] }, {
  screencast: false,
  keep: async ({ page, again }) => {
    await page.waitForTimeout(1000)
    // The window as it stood, which the second start has to show again: an ended program leaves a line on the page.
    const first = decodePng(await page.screenshot()).data
    const same = async () => {
      const { data } = decodePng(await page.screenshot())
      let off = 0
      for (let i = 0; i < data.length * 0.8; i += 4) if (data[i] !== first[i] || data[i + 1] !== first[i + 1]) off++
      return off < data.length * 0.8 / 4 / 100
    }
    await page.evaluate(() => globalThis.harness.stop())
    while (await same()) await page.waitForTimeout(100)
    const from = Date.now()
    await again()
    while (Date.now() - from < 30000 && !(await same())) await page.waitForTimeout(100)
    warm = Date.now() - from
    if (process.env.START_SHOT !== undefined) writeFileSync(process.env.START_SHOT, await page.screenshot())
  }
})
console.log(`first window: cold ${result.firstWindowMs} ms, warm ${warm} ms, ${result.idleCpu} % of a core still, ${result.error ?? 'no error'}`)
