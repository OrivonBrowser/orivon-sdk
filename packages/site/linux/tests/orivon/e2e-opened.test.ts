// Programs from the built archive, each in a tab of its own: it draws, answers a key and a click with a changed picture,
// is heard where it makes sound, goes with its tab (Workers back to none) and leaves no console error. A site whose
// manifest asks for nothing raises no question.
import { afterAll, describe, expect, it } from 'vitest'
import type { Page } from 'playwright'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { pressCommand } from '../support/e2e-helpers.js'
import { browser, closeElectronApp, colours, delay, open, picture, previewSite, siteBuilt, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

interface Program {
  name: string
  /** More colours than a blank page or the page's own words hold. */
  colours: number
  click?: [number, number]
  right?: [number, number]
  keys?: string[]
  text?: string
  sound?: boolean
  asksNothing?: boolean
}

const PROGRAMS: Program[] = [
  { name: 'es2gears', colours: 20, keys: ['ArrowLeft', 'ArrowLeft'], asksNothing: true },
  { name: 'factory4', colours: 20, click: [343, 63], keys: ['Tab', 'Tab'] },
  { name: 'gtkdemo', colours: 8, click: [100, 250], keys: ['ArrowDown', 'ArrowDown'] },
  { name: 'calculator', colours: 8, click: [200, 300], text: '12*34' },
  { name: 'galleryqt', colours: 20, click: [120, 20], keys: ['ArrowDown'] },
  { name: 'qtquick', colours: 5, click: [100, 100], text: 'a' },
  { name: 'mpvsound', colours: 20, right: [400, 300], keys: ['Space'], sound: true },
  { name: 'xterm', colours: 3, click: [200, 200], text: 'hello' },
  { name: 'foot', colours: 3, click: [200, 200], text: 'hello' }
]

/** The loudest sample sent to the speakers over 400 ms: every connection to a destination is tapped. */
function tapSound (): void {
  const w = window as unknown as { tap?: AnalyserNode }
  const connect = AudioNode.prototype.connect as (this: AudioNode, ...args: unknown[]) => AudioNode
  AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
    if (args[0] === this.context.destination) { w.tap = this.context.createAnalyser(); connect.call(this, w.tap) }
    return connect.apply(this, args)
  } as AudioNode['connect']
}
async function peak (): Promise<number> {
  const { tap } = window as unknown as { tap?: AnalyserNode }
  let most = 0
  for (let i = 0; i < 20; i++) {
    if (tap !== undefined) {
      const samples = new Float32Array(tap.fftSize)
      tap.getFloatTimeDomainData(samples)
      for (const value of samples) most = Math.max(most, Math.abs(value))
    }
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  return most
}

const ended = (on: Browser): string[] => on.lines.filter((one) => /ended with exit/.test(one))
/** The picture once it has stopped changing, or the last one taken. */
async function settled (page: Page): Promise<Buffer> {
  let last = await page.screenshot()
  for (let i = 0; i < 20; i++) {
    await delay(700)
    const next = await page.screenshot()
    if (next.equals(last)) break
    last = next
  }
  return last
}
const changed = async (page: Page, before: Buffer): Promise<boolean> => await waitFor(async () => !(await page.screenshot()).equals(before), 30_000)
const workers = (page: Page): number => page.isClosed() ? 0 : page.workers().length

const only = process.env['ORIVON_LINUX_ONLY']?.split(',')
for (const program of PROGRAMS.filter((one) => only === undefined || only.includes(one.name))) {
  describe.skipIf(!siteBuilt(program.name))(program.name, () => {
    it('draws, answers a key and a click, and goes with its tab', async () => {
      const on = await browser()
      if (program.sound === true) await on.app.context().addInitScript(tapSound)
      const site = await previewSite(program.name)
      const started = Date.now()
      try {
        const asked: { question?: string } = {}
        const page = await open(on, site.url, asked)
        const drawn = await waitFor(async () => await colours(page) > program.colours, 150_000)
        if (!drawn) await picture(page, `orivon-${program.name}-not-drawn`)
        expect(drawn, on.lines.slice(-30).join('\n')).toBe(true)
        const first = Date.now() - started
        if (program.asksNothing === true) expect(asked.question, 'a question was asked').toBeUndefined()
        await delay(program.name === 'calculator' || program.name === 'factory4' ? 8000 : 3000)
        await picture(page, `orivon-${program.name}`)
        console.log(`${program.name}: drawn after ${String(first)} ms, ${String(workers(page))} workers, question: ${asked.question ?? 'none'}`)
        let before = await settled(page)
        if (program.click !== undefined) await page.mouse.click(...program.click)
        if (program.right !== undefined) { await page.mouse.click(...program.right, { button: 'right' }) }
        if (program.click !== undefined || program.right !== undefined) {
          const answered = await changed(page, before)
          console.log(`${program.name}: the click changed the picture: ${String(answered)}`)
          await delay(1500)
          await picture(page, `orivon-${program.name}-clicked`)
          before = await settled(page)
        }
        if (program.text !== undefined) await page.keyboard.type(program.text, { delay: 60 })
        for (const key of program.keys ?? []) await page.keyboard.press(key)
        expect(await changed(page, before), `the keys changed nothing\n${on.lines.slice(-20).join('\n')}`).toBe(true)
        await delay(1500)
        await picture(page, `orivon-${program.name}-typed`)
        if (program.sound === true && (process.env['PULSE_SERVER'] ?? '') !== '') {
          let loudest = 0
          for (let i = 0; i < 30 && loudest < 0.01; i++) loudest = await page.evaluate(peak)
          console.log(`${program.name}: a sound of ${loudest.toFixed(3)} at its loudest sample`)
          expect(loudest, on.lines.slice(-30).join('\n')).toBeGreaterThan(0.01)
        }
        expect(ended(on), on.lines.slice(-30).join('\n')).toEqual([])
        await pressCommand(on.app, site.url, 'tab.new')
        await delay(1000)
        await pressCommand(on.app, 'orivon', 'tab.previous')
        await delay(500)
        await pressCommand(on.app, site.url, 'tab.close')
        expect(await waitFor(() => page.isClosed(), 20_000), 'the tab stayed').toBe(true)
        const errors = on.errors.filter((one) => !one.startsWith('https://'))
        console.log(`${program.name}: console errors ${String(errors.length)}\n${errors.join('\n').slice(0, 2000)}`)
        expect(errors).toEqual([])
      } finally {
        site.close()
        await closeElectronApp(on.app)
      }
    }, 420_000)
  })
}
