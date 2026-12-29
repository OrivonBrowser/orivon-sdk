// From the address to the first window, step by step, cold (a new profile) and warm (the same browser, a new load).
// A measurement, run only with ORIVON_LINUX_STARTUP=1. The server is this computer's, so the network costs nothing.
import { it } from 'vitest'
import { join } from 'node:path'
import { pressKey } from '../support/e2e-helpers.js'
import { browser, closeElectronApp, delay, ISOLATING, open, serve, siteBuilt, SITES, waitFor, type Browser, type Served } from './support.js'

// Only programs that say a line once their window is there. A picture cannot time it: open() waits some seconds for a
// question a second visit never asks, and a page holds colours before the window does.
const NAMES = process.env['ORIVON_LINUX_STARTUP'] === '1' ? ['input', 'foot', 'chooser'].filter(siteBuilt) : []
// What each program's own lines say first once its window is there.
const DRAWN: Record<string, RegExp> = { input: /^focus$/, foot: /xkbcommon|couldn't find a Compose|input\.c/, chooser: /chooser: window shown/ }
const STEPS = ['/', '/.well-known/orivon.json', '/page.js', '/orivon-linux/app.json', '/orivon-linux/display.js', '/orivon-linux/app.wasm']

async function measure (on: Browser, site: Served, name: string): Promise<string> {
  let drawn = 0
  const heard = (message: { text: () => string }): void => { if (drawn === 0 && DRAWN[name]?.test(message.text()) === true) drawn = Date.now() }
  on.app.context().on('console', heard)
  site.hits.length = 0
  const start = Date.now()
  await open(on, site.url)
  await waitFor(() => drawn !== 0, 60_000)
  on.app.context().off('console', heard)
  // The last of each: a granted site is loaded again, and the person waits for the load that shows.
  const at = STEPS.map((path) => [path.slice(path.lastIndexOf('/') + 1) || 'document', site.hits.filter((hit) => hit.path === path).at(-1)?.at])
  return [...at, ['first window', drawn || undefined]].map(([step, when]) => `${String(step)} ${when === undefined ? '-' : String((when as number) - start)}`).join(', ')
}

for (const name of NAMES) {
  it(`measures the start of ${name}`, async () => {
    const site = await serve(join(SITES, name, 'dist'), {}, ISOLATING)
    const on = await browser()
    try {
      console.log(`${name} cold, ms from the press of Enter: ${await measure(on, site, name)}`)
      await delay(1000)
      const tabs = async (): Promise<number> => await on.app.evaluate(({ webContents }, url) => webContents.getAllWebContents().filter((one) => one.getURL().startsWith(url)).length, site.url)
      await pressKey(on.app, site.url, 'T', ['control'])
      await delay(1000)
      await pressKey(on.app, site.url, 'W', ['control'])
      await waitFor(async () => await tabs() === 0)
      await delay(1000)
      console.log(`${name} warm: ${await measure(on, site, name)}`)
    } finally {
      site.server.close()
      await closeElectronApp(on.app)
    }
  }, 240_000)
}
it.skipIf(NAMES.length > 0)('is measured only when asked, with ORIVON_LINUX_STARTUP=1', () => {})
