#!/usr/bin/env node
// pentobi-move.mjs <app.wasm> <files> <out>: picks Pentobi's first piece, walks it with the arrow keys onto the first
// player's start field (a key pressed while the piece still glides is not taken, so the board is read after each),
// plays it and quits.
import { writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { open } from './open.mjs'
import { decodePng } from './lib/png.mjs'

const [program, files, out] = process.argv.slice(2).map((path) => resolve(path))
// The field (column, row) of the 14x14 board whose centre is at (28 + 36 column, 123 + 36 row) of a 1000x700 window.
function purple (png) {
  const { data, width } = decodePng(png)
  const found = []
  for (let row = 0; row < 14; row++) {
    for (let column = 0; column < 14; column++) {
      // Beside the centre: the start field's dot is purple too.
      const at = ((123 + 36 * row + 12) * width + 28 + 36 * column + 12) * 4
      if (data[at] > 120 && data[at + 1] < 90 && data[at + 2] > 170) found.push({ column, row })
    }
  }
  return found
}
const said = { cells: [], keys: 0 }
const result = await open({
  program: resolve(program), files, out, width: 1000, height: 700, limit: 120, args: ['--desktop'],
  env: { HOME: '/tmp', LANG: 'C.UTF-8', QT_QPA_PLATFORM: 'wayland', FONTCONFIG_FILE: '/orivon/app/fonts.conf' },
  steps: [{ type: 'sleep', ms: 10000 }, { type: 'sleep', ms: 3000 }, { type: 'click', x: 547, y: 150 }, { type: 'sleep', ms: 1500 }]
}, {
  keep: async ({ page }) => {
    const press = async (key) => { await page.keyboard.press(key); said.keys++; await page.waitForTimeout(700) }
    await press('ArrowLeft')
    for (; said.keys < 60;) {
      const cells = purple(await page.screenshot())
      const top = cells[0]
      if (top === undefined) { await press('ArrowLeft'); continue }
      if (top.column === 4 && top.row === 4) break
      await press(top.column < 4 ? 'ArrowRight' : top.column > 4 ? 'ArrowLeft' : top.row < 4 ? 'ArrowDown' : 'ArrowUp')
    }
    writeFileSync(join(out, 'placed.png'), await page.screenshot())
    await press('Enter')
    await page.waitForTimeout(2000)
    const after = await page.screenshot()
    writeFileSync(join(out, 'played.png'), after)
    said.cells = purple(after)
    await page.keyboard.press('Control+q')
    await page.waitForFunction(() => globalThis.harness.said.exit !== null, undefined, { timeout: 15000 })
  }
})
console.log(JSON.stringify({ exit: result.exit, error: result.error, keys: said.keys, cells: said.cells }))
