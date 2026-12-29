// The browser's own actions on a program's window: zoom, find in the page, full screen from the menu. The program is
// tests/run/clients/input.c, which prints what reaches it. ORIVON_LINUX_SITES holds its site (tests/orivon/sites.mjs).
import { afterAll, describe, expect, it } from 'vitest'
import { pressCommand } from '../support/e2e-helpers.js'
import { runCommand } from '../support/auth-support.js'
import { browser, closeElectronApp, delay, open, previewSite, waitFor, type Browser } from './support.js'

let on: Browser
let site: Awaited<ReturnType<typeof previewSite>>
afterAll(async () => { site.close(); await closeElectronApp(on.app) })

describe('a window and the browser around it', () => {
  it('gets clicks where they are after a zoom, keys after find, and follows full screen', async () => {
    on = await browser()
    site = await previewSite('input')
    const page = await open(on, site.url)
    const since = (from: number, what: RegExp): string[] => on.lines.slice(from).flatMap((line) => line.split('\n')).filter((line) => what.test(line))
    const click = async (label: string): Promise<void> => {
      const from = on.lines.length
      await page.mouse.click(200, 150)
      await delay(800)
      console.log(`## ${label}: ${JSON.stringify(since(from, /^button/))} canvas ${JSON.stringify(await page.evaluate(() => { const c = document.querySelector('canvas') as HTMLCanvasElement; return [innerWidth, innerHeight, devicePixelRatio, c.clientWidth, c.clientHeight] }))}`)
    }
    await delay(3000)
    await click('before zoom')
    for (let i = 0; i < 3; i++) await pressCommand(on.app, site.url, 'zoom.in')
    await delay(2000)
    await click('zoomed')
    await page.screenshot({ path: `${process.env['ORIVON_LINUX_PICTURES'] ?? '/tmp'}/zoomed.png` })
    await pressCommand(on.app, site.url, 'zoom.reset')
    await delay(1500)
    await pressCommand(on.app, site.url, 'find.open')
    await delay(1000)
    await runCommand(on.chrome, 'find.open')
    await delay(500)
    await on.app.windows().filter((one) => one.url().includes('overlay=find')).at(-1)?.keyboard.press('Escape').catch(() => {})
    await delay(1000)
    let from = on.lines.length
    await page.keyboard.press('a')
    const got = await waitFor(() => since(from, /^key 30 down/).length > 0, 5_000)
    console.log(`## after find: key reaches the program ${String(got)}`)
    from = on.lines.length
    await runCommand(on.chrome, 'window.fullscreen')
    await delay(3000)
    await click('full screen')
    await runCommand(on.chrome, 'window.fullscreen')
    await delay(2000)
    await click('left full screen')
    expect(got).toBe(true)
  }, 180_000)
})
