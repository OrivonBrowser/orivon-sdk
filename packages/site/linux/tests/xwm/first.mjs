// first.mjs <xsession.wasm> <files folder> <out folder> <program path in the page> [argument]...: the time from spawn to the
// first picture that is not the page's ground, in a tab, and the time of each program's start and end inside it.
import { decodePng } from '../run/lib/png.mjs'
import { open } from '../run/open.mjs'
import { environment } from '../../serve/x11.js'

const [xsession, files, out, ...args] = process.argv.slice(2)
let shown = 0
// The page's ground is dark: a window of these programs is light somewhere along the diagonal.
const light = async (page) => {
  const { data, width } = decodePng(await page.screenshot({ clip: { x: 0, y: 0, width: 400, height: 400 } }))
  for (let i = 0; i < width; i += 5) if (data[(i * width + i) * 4] > 160) return true
  return false
}
await open({ program: xsession, args, files, out, script: undefined, width: 800, height: 600, limit: 200, env: { ...environment, PATH: '/bin:/usr/bin', ...JSON.parse(process.env.EXTRA_ENV ?? '{}') },
  steps: [{ type: 'sleep', ms: 0 }] }, {
  keep: async ({ page, result }) => {
    const start = Date.now()
    let ground = false
    while (shown === 0 && Date.now() - start < 60000) {
      const found = await light(page)
      if (!found) ground = true
      if (found && ground) shown = Date.now()
      else await page.waitForTimeout(20)
    }
    console.log(`first window: ${shown === 0 ? 'never' : `${shown - start} ms after spawn`}`)
    for (const line of result.console.filter((l) => l.startsWith('log: '))) console.log(line)
  }
})
