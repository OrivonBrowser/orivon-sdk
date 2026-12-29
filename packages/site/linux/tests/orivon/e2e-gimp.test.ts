// GIMP in a tab. A PNG of the person's computer is picked through the page's file dialog, painted on, saved over in place,
// and found so when the site is opened again with the same profile. The site is sites.json's with picked-start.ts in place
// of its page (picked-page.mjs). The times from the press that starts it to the picture on screen are printed.
import { afterAll, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { stubNativeDialogs } from '../support/question-support.js'
import { browser, closeElectronApp, colours, delay, ISOLATING, open, picture, profileDirOf, serve, siteBuilt, SITES, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

/** The picture's colour, which no part of GIMP's own window has. */
const BLUE = [30, 90, 220] as const

interface Seen { blue: number, black: number, x: number, y: number, width: number, height: number }

/** Counts the picture's colour and black inside `png`, and the box of the colour. */
async function look (page: Page, png: Buffer, black = false): Promise<Seen> {
  return await page.evaluate(async ({ data, BLUE, black }) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d') as OffscreenCanvasRenderingContext2D
    context.drawImage(image, 0, 0)
    const p = context.getImageData(0, 0, image.width, image.height).data
    let blue = 0; let dark = 0; let left = image.width; let top = image.height; let right = 0; let bottom = 0
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        const i = (y * image.width + x) * 4
        if (black && (p[i] as number) < 40 && (p[i + 1] as number) < 40 && (p[i + 2] as number) < 40) dark++
        if (Math.abs((p[i] as number) - BLUE[0]) > 8 || Math.abs((p[i + 1] as number) - BLUE[1]) > 8 || Math.abs((p[i + 2] as number) - BLUE[2]) > 8) continue
        blue++
        if (x < left) left = x
        if (x > right) right = x
        if (y < top) top = y
        if (y > bottom) bottom = y
      }
    }
    return { blue, black: dark, x: left, y: top, width: right - left, height: bottom - top }
  }, { data: png.toString('base64'), BLUE, black })
}

async function bluePng (page: Page): Promise<Buffer> {
  const url = await page.evaluate((c) => {
    const canvas = document.createElement('canvas')
    canvas.width = 400
    canvas.height = 300
    const context = canvas.getContext('2d') as CanvasRenderingContext2D
    context.fillStyle = `rgb(${String(c[0])}, ${String(c[1])}, ${String(c[2])})`
    context.fillRect(0, 0, 400, 300)
    return canvas.toDataURL('image/png')
  }, BLUE)
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
}

/** Picks `file` and waits until the picture is on screen. `window` and `ms` are the milliseconds from the press to the first
 * window and to the picture. A first start opens a welcome dialog over the picture, which Escape closes. */
async function start (on: Browser, page: Page, file: string): Promise<{ window: number, ms: number }> {
  expect(await waitFor(() => on.lines.some((one) => /^picked: ready/.test(one)), 60_000), on.lines.slice(-30).join('\n')).toBe(true)
  await stubNativeDialogs(on.app, { open: [file] })
  const from = Date.now()
  await page.mouse.click(300, 300)
  let window = 0
  let seen = await look(page, await page.screenshot())
  let pressed = Date.now()
  while (seen.blue < 50_000 && Date.now() - from < 120_000) {
    await delay(500)
    if (window === 0 && await colours(page) > 30) window = Date.now() - from
    if (window !== 0 && Date.now() - pressed > 4000) {
      await page.keyboard.press('Escape')
      pressed = Date.now()
    }
    seen = await look(page, await page.screenshot())
  }
  await picture(page, 'orivon-gimp-first')
  expect(seen.blue, on.lines.slice(-30).join('\n')).toBeGreaterThan(50_000)
  return { window, ms: Date.now() - from }
}

describe.skipIf(!siteBuilt('gimp'))('GIMP', () => {
  it('paints on the picked PNG, saves over it, and finds it at the next visit', async () => {
    const scratch = mkdtempSync(join(tmpdir(), 'ui-gimp-'))
    const file = join(scratch, 'blue.png')
    let on: Browser = await browser()
    let site = await serve(join(SITES, 'gimp', 'dist'), {}, ISOLATING)
    const port = Number(new URL(site.url).port)
    let profile: string | undefined
    try {
      let page = await open(on, site.url)
      writeFileSync(file, await bluePng(page))
      const cold = await start(on, page, file)
      console.log(`gimp: first visit, window ${String(cold.window)} ms, picture ${String(cold.ms)} ms`)
      await delay(3000)
      const open1 = await look(page, await page.screenshot())
      await picture(page, 'orivon-gimp-open')
      const { x, y, width, height } = open1
      await page.mouse.move(x + width * 0.2, y + height * 0.5)
      await page.mouse.down()
      for (let i = 1; i <= 12; i++) await page.mouse.move(x + width * (0.2 + i * 0.05), y + height * 0.5, { steps: 2 })
      await page.mouse.up()
      await delay(3000)
      await picture(page, 'orivon-gimp-painted')
      expect((await look(page, await page.screenshot())).blue).toBeLessThan(open1.blue)
      // File > Overwrite has no key of its own: it is found by the search of actions.
      await page.keyboard.press('/')
      await delay(2000)
      await page.keyboard.type('overwrite', { delay: 80 })
      await delay(2000)
      await page.keyboard.press('Enter')
      await delay(5000)
      await picture(page, 'orivon-gimp-overwrite')
      await page.keyboard.press('Enter')
      let saved = { blue: 0, black: 0 }
      const before = Date.now()
      while (Date.now() - before < 60_000 && saved.black < 100) {
        await delay(1000)
        saved = await look(page, readFileSync(file), true).catch(() => saved)
      }
      await picture(page, 'orivon-gimp-saved')
      expect(saved.black, on.lines.slice(-30).join('\n')).toBeGreaterThan(100)
      expect(saved.blue).toBeGreaterThan(50_000)
      expect(readdirSync(scratch)).toEqual(['blue.png'])

      profile = profileDirOf(on.app)
      site.server.close()
      await closeElectronApp(on.app, undefined, { keepProfile: true })
      // What the first start learnt of the plug-ins is kept with the site's files, so the next one asks none of them.
      expect(readdirSync(profile, { recursive: true, encoding: 'utf8' }).filter((path) => path.endsWith('pluginrc'))).toHaveLength(1)
      on = await browser([], profile)
      site = await serve(join(SITES, 'gimp', 'dist'), {}, ISOLATING, port)
      page = await open(on, site.url)
      const warm = await start(on, page, file)
      console.log(`gimp: next visit, window ${String(warm.window)} ms, picture ${String(warm.ms)} ms`)
      await delay(3000)
      await picture(page, 'orivon-gimp-again')
      // What was painted is in the picture opened again.
      expect((await look(page, await page.screenshot())).blue).toBeLessThan(open1.blue)
      expect(on.lines.filter((line) => line.startsWith('pageerror'))).toEqual([])
    } catch (error) {
      console.log(on.lines.slice(-60).join('\n'))
      throw error
    } finally {
      site.server.close()
      await closeElectronApp(on.app)
      rmSync(scratch, { recursive: true, force: true })
    }
  }, 480_000)
})
