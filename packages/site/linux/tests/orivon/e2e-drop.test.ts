// A file dragged from the computer onto a program's window: opened where it is, saved over, with no dialog of the program's.
import { afterAll, describe, expect, it } from 'vitest'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { pickableDir } from '../support/pickable-dir.js'
import { browser, closeElectronApp, delay, ISOLATING, open, picture, serve, siteBuilt, SITES, waitFor } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

describe.skipIf(!siteBuilt('mousepad'))('a drop on Mousepad', () => {
  it('opens the dropped file and saves over it; a folder is refused with a line', async () => {
    const scratch = pickableDir('ui-drop-')
    const file = join(scratch, 'my note.txt')
    mkdirSync(join(scratch, 'folder'))
    writeFileSync(file, 'old line\n')
    const on = await browser()
    const site = await serve(join(SITES, 'mousepad', 'dist'), {}, ISOLATING)
    try {
      const page = await open(on, site.url)
      await delay(15_000)
      const cdp = await page.context().newCDPSession(page)
      const drop = async (path: string): Promise<void> => {
        const data = { items: [], files: [path], dragOperationsMask: 1 }
        for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await cdp.send('Input.dispatchDragEvent', { type, x: 300, y: 300, data })
      }
      await drop(file)
      await delay(8000)
      await picture(page, 'orivon-drop-open')
      await page.keyboard.press('Control+End')
      await page.keyboard.type('typed', { delay: 50 })
      await page.keyboard.press('Control+s')
      expect(await waitFor(() => readFileSync(file, 'utf8').includes('typed'), 30_000), on.lines.slice(-30).join('\n')).toBe(true)
      expect(readFileSync(file, 'utf8')).toContain('old line')
      expect(readdirSync(scratch).sort()).toEqual(['folder', 'my note.txt'])
      await drop(join(scratch, 'folder'))
      expect(await waitFor(() => on.lines.some((line) => line.includes('no dropped folder')), 10_000), on.lines.slice(-30).join('\n')).toBe(true)
    } finally {
      console.log(on.lines.filter((line) => /drop|picked/i.test(line)).join('\n'))
      site.server.close()
      await closeElectronApp(on.app)
      rmSync(scratch, { recursive: true, force: true })
    }
  }, 240_000)
})
