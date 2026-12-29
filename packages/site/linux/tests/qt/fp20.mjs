// fp20.mjs <featherpad.wasm> <its files> <out folder> [times]: a new document each time, Save As, its name typed at 10 ms a
// key as soon as the dialog is drawn, and the file looked for under exactly that name.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { open } from '../run/open.mjs'
import { decodePng } from '../run/lib/png.mjs'

const [program, files, to, times = '20'] = process.argv.slice(2)
if (to === undefined) { console.error('usage: fp20.mjs <featherpad.wasm> <files> <out> [times]'); process.exit(64) }
const out = resolve(to)
mkdirSync(out, { recursive: true })
const whole = []
const lost = []
const run = {
  program: resolve(program), files: resolve(files), width: 800, height: 600, limit: 400, out,
  env: { FONTCONFIG_FILE: '/orivon/app/fonts.conf', HOME: '/tmp', LANG: 'C.UTF-8', QT_QPA_PLATFORM: 'wayland' },
  args: ['--standalone'], steps: [{ type: 'sleep', ms: 8000 }]
}
const result = await open(run, {
  keep: async ({ page }) => {
    await page.mouse.click(300, 300)
    for (let i = 1; i <= Number(times); i++) {
      const name = `note${String(i).padStart(2, '0')}.txt`
      await page.keyboard.type('x', { delay: 10 })
      await page.keyboard.press('Control+s')
      // Left of "Files of type" the dialog is grey and the document is white.
      for (let at = 0; at < 200; at++) {
        if (decodePng(await page.screenshot({ clip: { x: 90, y: 470, width: 2, height: 2 } })).data[0] !== 255) break
        await page.waitForTimeout(20)
      }
      await page.keyboard.type(name, { delay: 10 })
      await page.keyboard.press('Enter')
      let found = false
      for (let at = 0; at < 60 && !found; at++) {
        await page.waitForTimeout(100)
        found = await page.evaluate(async (name) => await globalThis.harness.read(name) !== undefined, name)
      }
      if (found) whole.push(name)
      else {
        lost.push(name)
        writeFileSync(join(out, `${name}.png`), await page.screenshot())
        await page.keyboard.press('Escape')
      }
      await page.keyboard.press('Control+n')
      await page.waitForTimeout(500)
    }
    writeFileSync(join(out, 'end.png'), await page.screenshot())
  }
})
console.log(JSON.stringify({ whole: whole.length, lost, error: result.error }))
process.exit(lost.length === 0 && result.error === null ? 0 : 1)
