// doom.mjs <chocolate-doom.wasm> <share folder> <out folder>: title, menu, a level by keys, mouse with the pointer locked, a saved
// game, quit from the menu (and a key at the text screen after it), started again, the game loaded. Ends 0 when all of it held.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { open } from '../open.mjs'
import { meter } from './meter.mjs'

const [program, files, out] = process.argv.slice(2)
const said = []
const fails = []
const check = (ok, what) => { if (!ok) fails.push(what) }
const wait = (page, ms) => page.waitForTimeout(ms)
const shot = async (page, name) => writeFileSync(join(out, `${name}.png`), await page.screenshot())
const key = async (page, name, ms = 80) => { await page.keyboard.down(name); await wait(page, ms); await page.keyboard.up(name); await wait(page, 500) }
const exit = (page) => page.evaluate(() => globalThis.harness.said.exit)
const loudest = () => Math.max(0, ...said.map((line) => Number(/^audio peak ([\d.]+)/.exec(line)?.[1] ?? 0)))
const quit = async (page) => {
  await key(page, 'F10'); await key(page, 'y'); await wait(page, 5000); await shot(page, 'endoom')
  await key(page, 'Enter'); await wait(page, 3000)
  check((await exit(page))?.code === 0, 'it did not end from its menu')
}
const keep = async ({ page, again }) => {
  await wait(page, 12000); await shot(page, '1-title')
  await key(page, 'Escape'); await key(page, 'Enter'); await key(page, 'Enter'); await wait(page, 4000); await shot(page, '2-level')
  await key(page, 'ArrowUp', 1500); await key(page, 'ArrowRight', 700); await shot(page, '3-moved')
  await page.mouse.click(400, 300); await wait(page, 800)
  check(await page.evaluate(() => document.pointerLockElement !== null), 'the pointer was not locked')
  for (let i = 1; i <= 20; i++) { await page.mouse.move(400 + i * 12, 300); await wait(page, 30) }
  await page.mouse.down(); await wait(page, 600); await page.mouse.up(); await wait(page, 300); await shot(page, '4-mouse')
  await key(page, 'F2'); await key(page, 'Enter'); await page.keyboard.type('one', { delay: 80 }); await key(page, 'Enter'); await wait(page, 2000); await shot(page, '5-saved')
  check(loudest() > 0.05, 'nothing was heard')
  await quit(page)
  await again(); await wait(page, 12000)
  await key(page, 'F3'); await shot(page, '6-load'); await key(page, 'Enter'); await wait(page, 3000); await shot(page, '7-loaded')
  await quit(page)
}
// The home is among the site's files, where what a program saves is kept.
const run = { program, files, out, steps: [], args: ['-iwad', '/orivon/app/games/doom/freedoom2.wad', '-window'], width: 800, height: 600, env: { HOME: '/orivon/app/home' }, limit: 250, flags: [], init: meter }
const result = await open(run, { keep, before: ({ page }) => { page.on('console', (message) => said.push(message.text())) } })
check(result.error === null, result.error)
process.stderr.write(`${fails.length === 0 ? 'doom: all held' : `doom: ${fails.join('; ')}`}\n`)
process.exit(fails.length === 0 ? 0 : 1)
