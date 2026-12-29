// A GTK program's file chooser is the browser's own picker: the program opens a file of the person's computer, changes it
// there, saves another, and asks a question of its own. The site is chooser.c of this folder. The system dialog is
// answered in the main process and the save picker in the page, since neither is driven headless.
import { afterAll, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { stubNativeDialogs } from '../support/question-support.js'
import { browser, closeElectronApp, delay, open, picture, previewSite, siteBuilt, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

describe.skipIf(!siteBuilt('chooser'))('a program that opens and saves files', () => {
  it('reads and changes the file the person picked, saves another, and asks', async () => {
    const scratch = mkdtempSync(join(tmpdir(), 'ui-chooser-'))
    const file = join(scratch, 'notes.txt')
    writeFileSync(file, 'picked file contents\n')
    const on: Browser = await browser()
    const site = await previewSite('chooser')
    const said = async (line: RegExp): Promise<void> => {
      expect(await waitFor(() => on.lines.some((one) => line.test(one)), 40_000), `${String(line)}\n${on.lines.slice(-30).join('\n')}`).toBe(true)
    }
    try {
      const page = await open(on, site.url)
      await said(/^chooser: window shown/)
      await stubNativeDialogs(on.app, { open: [file] })
      // The save picker is the browser's own and nothing drives it here: it answers a file of the site's private storage.
      await page.evaluate(() => {
        (window as unknown as { showSaveFilePicker: () => Promise<FileSystemFileHandle> }).showSaveFilePicker = async () => await (await navigator.storage.getDirectory()).getFileHandle('out.txt', { create: true })
      })
      await delay(1000)
      await page.mouse.click(300, 300)
      await page.keyboard.press('o')
      await said(/^chooser: read picked file contents$/)
      await page.keyboard.press('c')
      await said(/^chooser: changed/)
      expect(readFileSync(file, 'utf8')).toBe('changed by the program\n')
      // GLib writes a file beside the old one and renames it over: the one beside lives in the page, and the rename
      // saves through the picked file.
      await page.keyboard.press('r')
      await said(/^chooser: replaced/)
      expect(readFileSync(file, 'utf8')).toBe('replaced by the program\n')
      expect(readdirSync(scratch)).toEqual(['notes.txt'])
      await page.keyboard.press('s')
      await said(/^chooser: saved/)
      expect(await page.evaluate(async () => await (await (await (await navigator.storage.getDirectory()).getFileHandle('out.txt')).getFile()).text())).toBe('saved by the program\n')
      await page.keyboard.press('d')
      await said(/^chooser: dialog shown/)
      await delay(1500)
      await picture(page, 'orivon-chooser')
      await page.keyboard.press('Alt+y')
      await said(/^chooser: answered yes$/)
      expect(on.lines.filter((line) => line.startsWith('pageerror'))).toEqual([])
    } finally {
      site.close()
      await closeElectronApp(on.app)
      rmSync(scratch, { recursive: true, force: true })
    }
  }, 240_000)
})
