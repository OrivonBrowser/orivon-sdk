// The portal's file chooser for what a GTK dialog does not ask: a folder, places to save several files, several files at
// once. The site is portal.c of this folder, which works on what it was given; the computer's copy is read back.
import { afterAll, describe, expect, it } from 'vitest'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { pickableDir } from '../support/pickable-dir.js'
import { stubNativeDialogs } from '../support/question-support.js'
import { browser, closeElectronApp, ISOLATING, open, serve, siteBuilt, SITES, waitFor } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

describe.skipIf(!siteBuilt('portal'))('the portal file chooser', () => {
  it('gives a folder, places to save several files and several files', async () => {
    const scratch = pickableDir('ui-portal-')
    const folder = join(scratch, 'my folder')
    mkdirSync(folder)
    writeFileSync(join(folder, 'a.txt'), 'old text\n')
    writeFileSync(join(folder, 'gone.txt'), 'bye\n')
    const out = join(scratch, 'out')
    mkdirSync(out)
    writeFileSync(join(scratch, 'first.txt'), 'the first\n')
    writeFileSync(join(scratch, 'second é.txt'), 'the second\n')
    const on = await browser()
    const site = await serve(join(SITES, 'portal', 'dist'), {}, ISOLATING)
    const said = async (line: RegExp): Promise<void> => {
      expect(await waitFor(() => on.lines.some((one) => line.test(one)), 40_000), `${String(line)}\n${on.lines.slice(-30).join('\n')}`).toBe(true)
    }
    try {
      const page = await open(on, site.url)
      const choose = async (paths: string[]): Promise<void> => {
        await stubNativeDialogs(on.app, { open: paths })
        await page.getByRole('button', { name: 'Choose' }).click()
      }
      await choose([folder])
      await said(/^portal: choices \[\('enc', 'utf8'\)\]$/)
      await said(/^portal: lists a\.txt\|gone\.txt$/)
      await said(/^portal: a reads old text$/)
      await said(/^portal: a reads safe save$/)
      await said(/^portal: moved size 8$/)
      await said(/^portal: unlink twice No such file or directory$/)
      await said(/^portal: lists a\.txt\|moved\.txt\|sub$/)
      // What the program did is on the computer.
      expect(readdirSync(folder).sort()).toEqual(['a.txt', 'moved.txt', 'sub'])
      expect(readFileSync(join(folder, 'a.txt'), 'utf8')).toBe('safe save\n')
      expect(readFileSync(join(folder, 'moved.txt'), 'utf8')).toBe('new one\n')
      expect(readFileSync(join(folder, 'sub', 'inner.txt'), 'utf8')).toBe('inside\n')
      await choose([out])
      await said(/^portal: SaveFiles answered 0$/)
      await said(/^portal: save to two words #%\.bin$/)
      expect(await waitFor(() => readdirSync(out).length === 2 && readFileSync(join(out, 'two words #%.bin'), 'utf8') === 'second\n', 20_000), readdirSync(out).join()).toBe(true)
      expect(readFileSync(join(out, 'one.bin'), 'utf8')).toBe('first\n')
      await choose([join(scratch, 'first.txt'), join(scratch, 'second é.txt')])
      await said(/^portal: first\.txt reads the first$/)
      await said(/^portal: second .\.txt reads the second$/)
      await stubNativeDialogs(on.app, {})
      await page.getByRole('button', { name: 'Choose' }).click()
      await said(/^portal: done/)
      expect(on.lines.filter((line) => line.startsWith('pageerror'))).toEqual([])
    } finally {
      console.log(on.lines.filter((line) => /portal|drop|picked/i.test(line)).join('\n'))
      site.server.close()
      await closeElectronApp(on.app)
      rmSync(scratch, { recursive: true, force: true })
    }
  }, 240_000)
})
