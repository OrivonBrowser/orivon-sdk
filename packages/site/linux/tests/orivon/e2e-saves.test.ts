// Programs saving, each in its own safe way, over a file the person picked. The sites are sites.json's, with the page of
// picked-start.ts put in their place (picked-page.mjs), which hands the picked file's path to the program.
import { afterAll, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { stubNativeDialogs } from '../support/question-support.js'
import { browser, closeElectronApp, delay, ISOLATING, open, picture, serve, siteBuilt, SITES, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

async function onPicked (name: string, run: (on: Browser, page: Awaited<ReturnType<typeof open>>, file: () => string, said: (line: RegExp) => Promise<void>) => Promise<void>): Promise<void> {
  const scratch = mkdtempSync(join(tmpdir(), 'ui-saves-'))
  const file = join(scratch, 'notes.txt')
  writeFileSync(file, 'old line\n')
  const on: Browser = await browser()
  const site = await serve(join(SITES, name, 'dist'), {}, ISOLATING)
  const said = async (line: RegExp): Promise<void> => {
    expect(await waitFor(() => on.lines.some((one) => line.test(one)), 60_000), `${String(line)}\n${on.lines.slice(-30).join('\n')}`).toBe(true)
  }
  try {
    const page = await open(on, site.url)
    await said(/^picked: ready/)
    await stubNativeDialogs(on.app, { open: [file] })
    await page.mouse.click(300, 300)
    await said(/^picked: started/)
    await run(on, page, () => readFileSync(file, 'utf8'), said)
    // Nothing a program made beside the file is on the person's disk.
    expect(readdirSync(scratch)).toEqual(['notes.txt'])
    expect(on.lines.filter((line) => line.startsWith('pageerror'))).toEqual([])
  } catch (error) {
    console.log(on.lines.slice(-40).join('\n'))
    throw error
  } finally {
    site.server.close()
    await closeElectronApp(on.app)
    rmSync(scratch, { recursive: true, force: true })
  }
}

describe.skipIf(!siteBuilt('vim'))('vim', () => {
  it('changes the picked file and writes it, its backup beside it in the page', async () => {
    await onPicked('vim', async (_on, _page, content, said) => {
      await said(/^picked: exit 0/)
      expect(content()).toBe('new line\n')
    })
  }, 240_000)
})

describe.skipIf(!siteBuilt('mousepad'))('Mousepad', () => {
  it('saves what was typed into the picked file, twice', async () => {
    await onPicked('mousepad', async (_on, page, content) => {
      await delay(8000)
      await picture(page, 'orivon-mousepad-open')
      await page.mouse.click(300, 300)
      await page.keyboard.press('Control+End')
      await page.keyboard.type('typed', { delay: 50 })
      await page.keyboard.press('Control+s')
      expect(await waitFor(() => content().includes('typed'), 30_000), content()).toBe(true)
      await page.keyboard.type('again', { delay: 50 })
      await page.keyboard.press('Control+s')
      expect(await waitFor(() => content().includes('typedagain'), 30_000), content()).toBe(true)
      await delay(4000)
      await picture(page, 'orivon-mousepad-saved')
    })
  }, 240_000)
})

// FeatherPad ends what it saves with a new line, so the second words stand on a line of their own.
describe.skipIf(!siteBuilt('featherpad'))('FeatherPad', () => {
  it('saves what was typed into the picked file, twice', async () => {
    await onPicked('featherpad', async (on, page, content) => {
      await delay(8000)
      await picture(page, 'orivon-featherpad-open')
      await page.mouse.click(300, 300)
      await page.keyboard.press('Control+End')
      await page.keyboard.type('typed', { delay: 50 })
      await page.keyboard.press('Control+s')
      expect(await waitFor(() => content().includes('typed'), 30_000), `${content()}\n${on.lines.slice(-20).join('\n')}`).toBe(true)
      await page.keyboard.type('again', { delay: 50 })
      await page.keyboard.press('Control+s')
      const twice = await waitFor(() => /typed\s*again/.test(content()), 30_000)
      await picture(page, 'orivon-featherpad-second')
      expect(twice, content()).toBe(true)
      expect(content()).toContain('old line')
      await delay(2000)
      await picture(page, 'orivon-featherpad-saved')
    })
  }, 240_000)
})
